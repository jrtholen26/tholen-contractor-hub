// @vitest-environment node
//
// Live tests for job management. They call the same server-side helpers the app's server
// functions call, with database clients built as the server builds them (publishable key plus
// the signed-in person's token), so row level security and the job triggers apply. Two
// businesses and six accounts are created, then removed again.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@/integrations/supabase/types";
import {
  addJobNote,
  loadDashboard,
  loadJob,
  loadJobOptions,
  loadJobs,
  registerBusinessOnce,
  saveCustomer,
  saveJob,
  setCustomerActive,
  setJobAssignments,
  setJobStatus,
} from "@/lib/data/business.server";
import { emptyCustomer } from "@/lib/data/customers";
import { emptyAddress, fieldStatusOptions, JOB_STATUSES, type JobInput, type JobWriteResult } from "@/lib/data/jobs";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

type Db = SupabaseClient<Database>;
type UserName = "ownerA" | "managerA" | "fieldA" | "fieldA2" | "formerA" | "ownerB";
interface TestUser { id: string; db: Db }

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const business = (name: string) => ({
  name,
  businessType: "Plumbing" as const,
  email: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
});
const id = (result: JobWriteResult | { ok: true; id: string } | { ok: false; message: string }) => {
  if (!result.ok) throw new Error(result.message);
  return result.id;
};

describe.skipIf(!configured)("job management", () => {
  let admin: Db;
  const users = {} as Record<UserName, TestUser>;
  let businessA = "";
  let businessB = "";
  let customerA = "";
  let inactiveA = "";
  let customerB = "";
  let job1 = "";
  let job2 = "";
  let jobB = "";

  const job = (over: Partial<JobInput> = {}): JobInput => ({
    title: "Water heater replacement",
    customerId: customerA,
    description: "",
    status: "new",
    priority: "normal",
    ...emptyAddress,
    scheduledStart: null,
    scheduledEnd: null,
    assigneeIds: [],
    ...over,
  });

  beforeAll(async () => {
    admin = createClient<Database>(url!, serviceKey!, options);
    for (const name of ["ownerA", "managerA", "fieldA", "fieldA2", "formerA", "ownerB"] as const) {
      const email = `hub-job-${runId}-${name.toLowerCase()}@example.com`;
      const password = `Pw-${runId}-${Math.random().toString(36).slice(2)}!`;
      const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: `Test ${name}` },
      });
      if (created.error) throw created.error;
      const signedIn = await createClient(url!, publishableKey!, options).auth.signInWithPassword({ email, password });
      if (signedIn.error) throw signedIn.error;
      const db = createClient<Database>(url!, publishableKey!, {
        ...options,
        global: { headers: { Authorization: `Bearer ${signedIn.data.session.access_token}` } },
      });
      users[name] = { id: created.data.user.id, db };
    }
    businessA = (await registerBusinessOnce(users.ownerA.db, users.ownerA.id, business(`Job A ${runId}`))).businessId;
    businessB = (await registerBusinessOnce(users.ownerB.db, users.ownerB.id, business(`Job B ${runId}`))).businessId;
    const team = await admin.from("memberships").insert([
      { business_id: businessA, user_id: users.managerA.id, role: "office_manager", status: "active" },
      { business_id: businessA, user_id: users.fieldA.id, role: "field_employee", status: "active" },
      { business_id: businessA, user_id: users.fieldA2.id, role: "field_employee", status: "active" },
      { business_id: businessA, user_id: users.formerA.id, role: "field_employee", status: "inactive" },
    ]);
    if (team.error) throw team.error;
    const { db, id: ownerA } = users.ownerA;
    customerA = id(await saveCustomer(db, ownerA, businessA, { ...emptyCustomer, name: "Joan Hartwell", phone: "(555) 010-0111" }));
    inactiveA = id(await saveCustomer(db, ownerA, businessA, { ...emptyCustomer, name: "Tom Rasmussen" }));
    id(await setCustomerActive(db, ownerA, businessA, inactiveA, false));
    customerB = id(await saveCustomer(users.ownerB.db, users.ownerB.id, businessB, { ...emptyCustomer, name: "Customer of B" }));
  }, 120_000);

  afterAll(async () => {
    if (!admin) return;
    const businessIds = [businessA, businessB].filter(Boolean);
    if (businessIds.length > 0) {
      expect((await admin.from("businesses").delete().in("id", businessIds)).error).toBeNull();
    }
    for (const user of Object.values(users)) {
      expect((await admin.auth.admin.deleteUser(user.id)).error).toBeNull();
    }
  }, 120_000);

  it("empty workspace: no jobs, an unknown job is not found, and the form offers the right choices", async () => {
    const { db, id: userId } = users.ownerA;
    expect(await loadJobs(db, userId, businessA)).toEqual({ isDemo: false, jobs: [] });
    expect((await loadJob(db, userId, businessA, crypto.randomUUID())).job).toBeNull();
    expect((await loadJob(db, userId, businessA, "not-an-id")).job).toBeNull();

    const choices = await loadJobOptions(db, userId, businessA);
    expect(choices.customers).toEqual([
      { id: customerA, label: "Joan Hartwell", isActive: true, address: emptyAddress },
      { id: inactiveA, label: "Tom Rasmussen", isActive: false, address: emptyAddress },
    ]);
    // Active members of this business only: not the deactivated member, nobody from business B.
    expect(choices.employees.map((employee) => employee.userId).sort()).toEqual(
      [users.ownerA.id, users.managerA.id, users.fieldA.id, users.fieldA2.id].sort(),
    );
    expect(await loadJobOptions(users.fieldA.db, users.fieldA.id, businessA)).toEqual({ customers: [], employees: [] });
  });

  it("create: numbers come from the database per business; customer and several employees are linked", async () => {
    const start = new Date(Date.now() + 86_400_000).toISOString();
    const end = new Date(Date.now() + 86_400_000 + 7_200_000).toISOString();
    job1 = id(
      await saveJob(users.ownerA.db, users.ownerA.id, businessA, job({
        description: "Replace the 40 gallon tank",
        status: "scheduled",
        scheduledStart: start,
        scheduledEnd: end,
        assigneeIds: [users.fieldA.id, users.managerA.id],
      })),
    );
    job2 = id(await saveJob(users.managerA.db, users.managerA.id, businessA, job({ title: "Drain inspection" })));
    jobB = id(await saveJob(users.ownerB.db, users.ownerB.id, businessB, job({ title: "B's job", customerId: customerB })));

    const stored = await admin.from("jobs").select("id, job_number, business_id, customer_id, created_by").in("id", [job1, job2, jobB]).order("created_at");
    expect(stored.data).toEqual([
      { id: job1, job_number: 1, business_id: businessA, customer_id: customerA, created_by: users.ownerA.id },
      { id: job2, job_number: 2, business_id: businessA, customer_id: customerA, created_by: users.managerA.id },
      { id: jobB, job_number: 1, business_id: businessB, customer_id: customerB, created_by: users.ownerB.id },
    ]);

    const { job: detail } = await loadJob(users.managerA.db, users.managerA.id, businessA, job1);
    expect(detail).toMatchObject({
      id: job1,
      number: "J-1",
      title: "Water heater replacement",
      description: "Replace the 40 gallon tank",
      status: "scheduled",
      customer: { id: customerA, label: "Joan Hartwell", phone: "(555) 010-0111", isActive: true },
      notes: [],
    });
    expect(Date.parse(detail!.scheduledStart!)).toBe(Date.parse(start));
    expect(Date.parse(detail!.scheduledEnd!)).toBe(Date.parse(end));
    expect(detail!.assignees.map((item) => item.name).sort()).toEqual(["Test fieldA", "Test managerA"]);

    const list = await loadJobs(users.ownerA.db, users.ownerA.id, businessA);
    expect(list.jobs.map((item) => item.number).sort()).toEqual(["J-1", "J-2"]);
    const listed = list.jobs.find((item) => item.id === job1);
    expect(listed?.customer).toBe("Joan Hartwell");
    expect(listed?.assignee.split(", ").sort()).toEqual(["Test fieldA", "Test managerA"]);
  });

  it("create and edit refuse inactive or foreign customers and ineligible employees", async () => {
    const { db, id: userId } = users.ownerA;
    const inactive = { ok: false, message: "That customer is inactive. Reactivate them or choose another customer." };
    const notYours = { ok: false, message: "Choose one of your customers." };
    const ineligible = { ok: false, message: "One of the selected employees is not an active member of this business." };

    expect(await saveJob(db, userId, businessA, job({ customerId: inactiveA }))).toEqual(inactive);
    expect(await saveJob(db, userId, businessA, job({ customerId: inactiveA }), job2)).toEqual(inactive);
    expect(await saveJob(db, userId, businessA, job({ customerId: customerB }))).toEqual(notYours);
    expect(await saveJob(db, userId, businessA, job({ assigneeIds: [users.formerA.id] }))).toEqual(ineligible);
    expect(await saveJob(db, userId, businessA, job({ assigneeIds: [users.ownerB.id] }))).toEqual(ineligible);
    expect(await setJobAssignments(db, userId, businessA, job2, [users.fieldA2.id, users.ownerB.id])).toEqual(ineligible);
    // The database refuses the same links when asked directly.
    expect((await db.from("jobs").insert({ business_id: businessA, customer_id: customerB, title: "X", job_number: 0 })).error).not.toBeNull();
    expect((await db.from("job_assignments").insert({ business_id: businessA, job_id: job2, user_id: users.ownerB.id })).error).not.toBeNull();
    expect((await admin.from("jobs").select("id").eq("business_id", businessA)).data).toHaveLength(2);
    expect((await admin.from("job_assignments").select("id").eq("job_id", job2)).data).toHaveLength(0);

    // A job keeps a customer who is deactivated later, and can still be edited.
    id(await setCustomerActive(db, userId, businessA, customerA, false));
    expect(await saveJob(db, userId, businessA, job({ title: "Drain camera inspection" }), job2)).toEqual({ ok: true, id: job2 });
    expect((await loadJob(db, userId, businessA, job2)).job?.customer).toMatchObject({ id: customerA, isActive: false });
    id(await setCustomerActive(db, userId, businessA, customerA, true));
  });

  it("edit: details, schedule and assignments change; the job number and business never do", async () => {
    const { db, id: userId } = users.managerA;
    const start = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const saved = await saveJob(db, userId, businessA, job({
      title: "Water heater replacement (50 gal)",
      description: "Customer upgraded the tank",
      status: "scheduled",
      scheduledStart: start,
      assigneeIds: [users.fieldA.id, users.fieldA2.id],
    }), job1);
    expect(saved).toEqual({ ok: true, id: job1 });

    const { job: detail } = await loadJob(db, userId, businessA, job1);
    expect(detail).toMatchObject({ number: "J-1", title: "Water heater replacement (50 gal)", description: "Customer upgraded the tank", scheduledEnd: null });
    expect(detail!.assignees.map((item) => item.name).sort()).toEqual(["Test fieldA", "Test fieldA2"]);

    expect((await db.from("jobs").update({ job_number: 99 }).eq("id", job1).select("id")).error).not.toBeNull();
    expect((await db.from("jobs").update({ business_id: businessB }).eq("id", job1).select("id")).error).not.toBeNull();

    id(await setJobAssignments(db, userId, businessA, job1, [users.fieldA.id]));
    expect((await loadJob(db, userId, businessA, job1)).job?.assignees).toEqual([{ userId: users.fieldA.id, name: "Test fieldA" }]);
  });

  it("status: owners and office managers may set any status", async () => {
    for (const status of JOB_STATUSES) {
      const who = status === "quoted" || status === "on_hold" ? users.managerA : users.ownerA;
      expect(await setJobStatus(who.db, who.id, businessA, job2, status)).toEqual({ ok: true, id: job2 });
      expect((await loadJob(who.db, who.id, businessA, job2)).job?.status).toBe(status);
    }
    const completed = await admin.from("jobs").select("status, completed_at").eq("id", job2).single();
    expect(completed.data).toEqual({ status: "cancelled", completed_at: null });
  });

  it("status: a field employee may only make the permitted moves, and only on assigned jobs", async () => {
    const { db, id: userId } = users.fieldA;
    const status = async () => (await admin.from("jobs").select("status").eq("id", job1).single()).data?.status;
    const refused = (to: string) => ({ ok: false, message: `You aren't allowed to mark this job as ${to}.` });

    // job1 is scheduled and assigned to fieldA.
    expect(fieldStatusOptions("scheduled")).toEqual(["in_progress", "on_hold", "completed"]);
    expect(await setJobStatus(db, userId, businessA, job1, "cancelled")).toEqual(refused("cancelled"));
    expect(await setJobStatus(db, userId, businessA, job1, "new")).toEqual(refused("new"));
    expect(await status()).toBe("scheduled");

    expect(await setJobStatus(db, userId, businessA, job1, "in_progress")).toEqual({ ok: true, id: job1 });
    expect(await setJobStatus(db, userId, businessA, job1, "on_hold")).toEqual({ ok: true, id: job1 });
    expect(await setJobStatus(db, userId, businessA, job1, "scheduled")).toEqual(refused("scheduled"));
    expect(await setJobStatus(db, userId, businessA, job1, "completed")).toEqual({ ok: true, id: job1 });
    // Completed is final for a field employee, as fieldStatusOptions says.
    expect(fieldStatusOptions("completed")).toEqual([]);
    expect(await setJobStatus(db, userId, businessA, job1, "in_progress")).toEqual(refused("in progress"));
    expect(await status()).toBe("completed");

    // Not assigned: the job does not exist for them. Nor can they edit, assign or create.
    const gone = { ok: false, message: "That job no longer exists, or you no longer have access to it." };
    const managersOnly = { ok: false, message: "Only owners and office managers can do that." };
    expect(await setJobStatus(users.fieldA2.db, users.fieldA2.id, businessA, job1, "in_progress")).toEqual(gone);
    expect(await saveJob(db, userId, businessA, job({ title: "Changed by field" }), job1)).toEqual(managersOnly);
    expect(await saveJob(db, userId, businessA, job({ title: "Created by field" }))).toEqual(managersOnly);
    expect(await setJobAssignments(db, userId, businessA, job1, [])).toEqual(managersOnly);
    expect((await db.from("jobs").update({ title: "Direct edit" }).eq("id", job1).select("id")).error).not.toBeNull();
    expect((await db.from("job_assignments").delete().eq("job_id", job1).select("id")).data).toEqual([]);
    expect((await admin.from("jobs").select("title").eq("id", job1).single()).data?.title).toBe("Water heater replacement (50 gal)");
  });

  it("field employees see only their assigned jobs", async () => {
    const assigned = await loadJobs(users.fieldA.db, users.fieldA.id, businessA);
    expect(assigned.jobs.map((item) => item.id)).toEqual([job1]);
    expect((await loadJob(users.fieldA.db, users.fieldA.id, businessA, job1)).job?.customer?.label).toBe("Joan Hartwell");
    expect((await loadJob(users.fieldA.db, users.fieldA.id, businessA, job2)).job).toBeNull();
    expect((await loadJobs(users.fieldA2.db, users.fieldA2.id, businessA)).jobs).toEqual([]);
    expect((await loadJob(users.fieldA2.db, users.fieldA2.id, businessA, job1)).job).toBeNull();
  });

  it("notes and activity: notes are added as yourself and the history is kept", async () => {
    id(await addJobNote(users.managerA.db, users.managerA.id, businessA, job1, "Customer wants a call before arrival"));
    id(await addJobNote(users.fieldA.db, users.fieldA.id, businessA, job1, "Old tank hauled away"));
    expect(await addJobNote(users.fieldA2.db, users.fieldA2.id, businessA, job1, "Not my job")).toEqual({
      ok: false,
      message: "That job no longer exists, or you no longer have access to it.",
    });

    const { job: detail } = await loadJob(users.ownerA.db, users.ownerA.id, businessA, job1);
    expect(detail!.notes.map((note) => [note.author, note.body])).toEqual([
      ["Test fieldA", "Old tank hauled away"],
      ["Test managerA", "Customer wants a call before arrival"],
    ]);
    const history = detail!.activity.map((item) => `${item.actor} ${item.description}`).reverse();
    expect(history[0]).toBe("Test ownerA created the job");
    for (const line of [
      "Test ownerA assigned Test fieldA",
      "Test ownerA assigned Test managerA",
      "Test managerA updated the job details",
      "Test managerA assigned Test fieldA2",
      "Test managerA removed Test managerA from the job",
      "Test managerA removed Test fieldA2 from the job",
      "Test fieldA changed the status from scheduled to in progress",
      "Test fieldA changed the status from in progress to on hold",
      "Test fieldA changed the status from on hold to completed",
      "Test managerA added a note",
      "Test fieldA added a note",
    ]) {
      expect(history).toContain(line);
    }
    // History cannot be rewritten by anyone signed in.
    expect((await users.ownerA.db.from("job_activity").delete().eq("job_id", job1).select("id")).error).not.toBeNull();
    // The assigned field employee reads the same notes and history.
    const forField = await loadJob(users.fieldA.db, users.fieldA.id, businessA, job1);
    expect(forField.job?.notes).toHaveLength(2);
    expect(forField.job?.activity.length).toBe(detail!.activity.length);
  });

  it("isolation: another business can neither see nor change these jobs", async () => {
    const { db, id: userId } = users.ownerB;
    for (const attempt of [
      () => loadJobs(db, userId, businessA),
      () => loadJob(db, userId, businessA, job1),
      () => loadJobOptions(db, userId, businessA),
      () => saveJob(db, userId, businessA, job({ title: "Intruder" })),
      () => saveJob(db, userId, businessA, job({ title: "Taken over" }), job1),
      () => setJobStatus(db, userId, businessA, job1, "cancelled"),
      () => addJobNote(db, userId, businessA, job1, "Intruder note"),
      () => setJobAssignments(db, userId, businessA, job1, []),
    ]) {
      await expect(attempt()).rejects.toThrow(/Forbidden/);
    }

    const gone = { ok: false, message: "That job no longer exists, or you no longer have access to it." };
    expect((await loadJob(db, userId, businessB, job1)).job).toBeNull();
    expect(await saveJob(db, userId, businessB, job({ title: "Taken over", customerId: customerB }), job1)).toEqual(gone);
    expect(await setJobStatus(db, userId, businessB, job1, "cancelled")).toEqual(gone);
    expect(await addJobNote(db, userId, businessB, job1, "Intruder note")).toEqual(gone);
    expect(await setJobAssignments(db, userId, businessB, job1, [])).toEqual(gone);
    expect(await saveJob(db, userId, businessB, job({ title: "Stolen customer", customerId: customerA }))).toEqual({
      ok: false,
      message: "Choose one of your customers.",
    });
    expect(await saveJob(db, userId, businessB, job({ customerId: customerB, assigneeIds: [users.fieldA.id] }))).toEqual({
      ok: false,
      message: "One of the selected employees is not an active member of this business.",
    });
    expect((await db.from("jobs").select("id").in("id", [job1, job2])).data).toEqual([]);
    expect((await db.from("job_notes").select("id").eq("job_id", job1)).data).toEqual([]);

    expect((await loadJobs(db, userId, businessB)).jobs.map((item) => [item.id, item.number])).toEqual([[jobB, "J-1"]]);
    expect((await loadJobOptions(db, userId, businessB)).employees.map((item) => item.userId)).toEqual([userId]);
    expect((await loadJob(users.ownerA.db, users.ownerA.id, businessA, jobB)).job).toBeNull();
    const intact = await admin.from("jobs").select("title, status").eq("id", job1).single();
    expect(intact.data).toEqual({ title: "Water heater replacement (50 gal)", status: "completed" });
    expect((await admin.from("job_notes").select("id").eq("job_id", job1)).data).toHaveLength(2);
  });

  it("dashboard: metrics and recent activity come from these jobs", async () => {
    const { db, id: userId } = users.ownerA;
    id(await saveJob(db, userId, businessA, job({
      title: "Furnace tune-up",
      status: "scheduled",
      scheduledStart: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      assigneeIds: [users.fieldA2.id],
    })));
    id(await setJobStatus(db, userId, businessA, job2, "in_progress"));
    const dashboard = await loadDashboard(db, userId, businessA);
    expect(dashboard.summary).toEqual({ activeJobs: 2, scheduledJobs: 1, jobsInProgress: 1, completedJobs: 1 });
    expect(dashboard.recentJobs.map((item) => item.number).sort()).toEqual(["J-1", "J-2", "J-3"]);
    expect(dashboard.upcoming.map((item) => [item.title, item.crew])).toEqual([["Furnace tune-up", "Test fieldA2"]]);
    expect(dashboard.activity[0]).toMatchObject({
      actor: "Test ownerA",
      description: "marked J-2 Drain camera inspection as in progress",
    });
    // A field employee's dashboard counts only their own jobs.
    const forField = await loadDashboard(users.fieldA.db, users.fieldA.id, businessA);
    expect(forField.summary).toEqual({ activeJobs: 0, scheduledJobs: 0, jobsInProgress: 0, completedJobs: 1 });
  });
});
