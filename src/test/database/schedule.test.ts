// @vitest-environment node
//
// Live tests for the schedule, job priority and service address. They call the same
// server-side helpers the app's server functions call, with database clients built as the
// server builds them (publishable key plus the signed-in person's token), so row level
// security and the job triggers apply. Two businesses and four accounts are created, then
// removed again.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@/integrations/supabase/types";
import {
  loadJob,
  loadJobOptions,
  loadSchedule,
  registerBusinessOnce,
  saveCustomer,
  saveJob,
  setJobStatus,
} from "@/lib/data/business.server";
import { emptyCustomer } from "@/lib/data/customers";
import { emptyAddress, type JobInput } from "@/lib/data/jobs";
import { UNASSIGNED, filterByEmployee, jobsOn, weekOf } from "@/lib/data/schedule";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

type Db = SupabaseClient<Database>;
type UserName = "ownerA" | "fieldA" | "fieldA2" | "ownerB";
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
const id = (result: { ok: true; id: string } | { ok: false; message: string }) => {
  if (!result.ok) throw new Error(result.message);
  return result.id;
};
const at = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).toISOString();
const week = weekOf(new Date(2027, 0, 5)); // Sun Jan 3 – Sat Jan 9, 2027
const from = week.start.toISOString();
const to = week.end.toISOString();
const customerAddress = {
  addressLine1: "412 Birch Lane",
  addressLine2: "",
  city: "Cedar Falls",
  state: "IA",
  postalCode: "50613",
};

describe.skipIf(!configured)("schedule, priority and service address", () => {
  let admin: Db;
  const users = {} as Record<UserName, TestUser>;
  let businessA = "";
  let businessB = "";
  let customerA = "";
  let customerB = "";
  let heater = "";

  const job = (over: Partial<JobInput> = {}): JobInput => ({
    title: "Water heater replacement",
    customerId: customerA,
    description: "",
    status: "scheduled",
    priority: "normal",
    ...emptyAddress,
    scheduledStart: null,
    scheduledEnd: null,
    assigneeIds: [],
    ...over,
  });
  const create = (over: Partial<JobInput>) =>
    saveJob(users.ownerA.db, users.ownerA.id, businessA, job(over)).then(id);

  beforeAll(async () => {
    admin = createClient<Database>(url!, serviceKey!, options);
    for (const name of ["ownerA", "fieldA", "fieldA2", "ownerB"] as const) {
      const email = `hub-sched-${runId}-${name.toLowerCase()}@example.com`;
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
    businessA = (await registerBusinessOnce(users.ownerA.db, users.ownerA.id, business(`Sched A ${runId}`))).businessId;
    businessB = (await registerBusinessOnce(users.ownerB.db, users.ownerB.id, business(`Sched B ${runId}`))).businessId;
    const team = await admin.from("memberships").insert([
      { business_id: businessA, user_id: users.fieldA.id, role: "field_employee", status: "active" },
      { business_id: businessA, user_id: users.fieldA2.id, role: "field_employee", status: "active" },
    ]);
    if (team.error) throw team.error;
    customerA = id(
      await saveCustomer(users.ownerA.db, users.ownerA.id, businessA, {
        ...emptyCustomer,
        name: "Joan Hartwell",
        ...customerAddress,
      }),
    );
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

  it("an empty schedule lists the business's own active team and nothing else", async () => {
    const schedule = await loadSchedule(users.ownerA.db, users.ownerA.id, businessA, from, to);
    expect(schedule).toMatchObject({ isDemo: false, canFilter: true, jobs: [], unscheduled: [] });
    expect(schedule.employees.map((employee) => employee.userId).sort()).toEqual(
      [users.ownerA.id, users.fieldA.id, users.fieldA2.id].sort(),
    );
  });

  it("the job form is offered the customer's address", async () => {
    const choices = await loadJobOptions(users.ownerA.db, users.ownerA.id, businessA);
    expect(choices.customers).toEqual([
      { id: customerA, label: "Joan Hartwell", isActive: true, address: customerAddress },
    ]);
  });

  it("saves priority and a service address, which stays put when the customer's address changes", async () => {
    const { db, id: owner } = users.ownerA;
    heater = await create({
      priority: "urgent",
      ...customerAddress,
      scheduledStart: at(5, 8),
      scheduledEnd: at(5, 10, 30),
      assigneeIds: [users.fieldA.id],
    });
    id(
      await saveCustomer(
        db,
        owner,
        businessA,
        { ...emptyCustomer, name: "Joan Hartwell", addressLine1: "9 New Street", city: "Waterloo", state: "IA", postalCode: "50701" },
        customerA,
      ),
    );
    const saved = (await loadJob(db, owner, businessA, heater)).job;
    expect(saved).toMatchObject({ priority: "urgent", address: customerAddress });

    // Editing: a different priority and a job-specific address.
    const changed = { ...customerAddress, addressLine1: "77 Depot Road", addressLine2: "Rear gate" };
    id(
      await saveJob(
        db,
        owner,
        businessA,
        job({ priority: "high", ...changed, scheduledStart: at(5, 8), scheduledEnd: at(5, 10, 30), assigneeIds: [users.fieldA.id] }),
        heater,
      ),
    );
    expect((await loadJob(db, owner, businessA, heater)).job).toMatchObject({ priority: "high", address: changed });
    // A job with no priority chosen and no address reads back as normal with empty lines.
    const plain = await create({ title: "Plain job", status: "completed" });
    expect((await loadJob(db, owner, businessA, plain)).job).toMatchObject({ priority: "normal", address: emptyAddress });
  });

  it("shows each job in the week it starts, in order, and lists open undated jobs separately", async () => {
    const { db, id: owner } = users.ownerA;
    await create({ title: "Furnace tune-up", scheduledStart: at(6, 13) }); // no end time, nobody assigned
    await create({ title: "First minute of the week", scheduledStart: from, assigneeIds: [users.fieldA2.id] });
    await create({ title: "First minute of next week", scheduledStart: to });
    await create({ title: "Next week", scheduledStart: at(12, 9), assigneeIds: [users.fieldA2.id] });
    await create({ title: "Waiting for a date", status: "new", priority: "low" });
    await create({ title: "Cancelled without a date", status: "cancelled" });

    const schedule = await loadSchedule(db, owner, businessA, from, to);
    expect(schedule.jobs.map((item) => item.title)).toEqual([
      "First minute of the week",
      "Water heater replacement",
      "Furnace tune-up",
    ]);
    expect(schedule.jobs[1]).toMatchObject({
      id: heater,
      number: "J-1",
      customer: "Joan Hartwell",
      status: "scheduled",
      priority: "high",
      assignees: [{ userId: users.fieldA.id, name: "Test fieldA" }],
      location: "77 Depot Road, Cedar Falls",
    });
    // The database returns the same moments in its own notation.
    expect(new Date(schedule.jobs[1]?.start ?? "").toISOString()).toBe(at(5, 8));
    expect(new Date(schedule.jobs[1]?.end ?? "").toISOString()).toBe(at(5, 10, 30));
    expect(schedule.jobs[2]).toMatchObject({ end: null, assignees: [] });
    // Open jobs without a date only: not the completed or cancelled ones.
    expect(schedule.unscheduled.map((item) => [item.title, item.priority])).toEqual([["Waiting for a date", "low"]]);

    // Days, the employee filter and the unassigned filter, as the page applies them.
    expect(jobsOn(schedule.jobs, new Date(2027, 0, 5)).map((item) => item.title)).toEqual(["Water heater replacement"]);
    expect(jobsOn(schedule.jobs, new Date(2027, 0, 7))).toEqual([]);
    expect(filterByEmployee(schedule.jobs, users.fieldA.id).map((item) => item.title)).toEqual(["Water heater replacement"]);
    expect(filterByEmployee(schedule.jobs, users.fieldA2.id).map((item) => item.title)).toEqual(["First minute of the week"]);
    expect(filterByEmployee(schedule.jobs, UNASSIGNED).map((item) => item.title)).toEqual(["Furnace tune-up"]);

    const nextWeek = weekOf(new Date(2027, 0, 12));
    const next = await loadSchedule(db, owner, businessA, nextWeek.start.toISOString(), nextWeek.end.toISOString());
    expect(next.jobs.map((item) => item.title)).toEqual(["First minute of next week", "Next week"]);
    const empty = weekOf(new Date(2027, 2, 2));
    expect((await loadSchedule(db, owner, businessA, empty.start.toISOString(), empty.end.toISOString())).jobs).toEqual([]);
  });

  it("a field employee sees only their own assigned jobs and no team list", async () => {
    const { db, id: field } = users.fieldA;
    const schedule = await loadSchedule(db, field, businessA, from, to);
    expect(schedule.canFilter).toBe(false);
    expect(schedule.employees).toEqual([]);
    expect(schedule.jobs.map((item) => item.title)).toEqual(["Water heater replacement"]);
    expect(schedule.jobs[0]?.assignees).toEqual([{ userId: field, name: "Test fieldA" }]);
    expect(schedule.unscheduled).toEqual([]);

    // The other field employee is on a different job this week and sees only that one.
    const other = await loadSchedule(users.fieldA2.db, users.fieldA2.id, businessA, from, to);
    expect(other.jobs.map((item) => item.title)).toEqual(["First minute of the week"]);
  });

  it("a field employee cannot reschedule, re-prioritise or re-address a job, but can move its status", async () => {
    const { db, id: field } = users.fieldA;
    const refused = await saveJob(db, field, businessA, job({ priority: "low", scheduledStart: at(8, 8) }), heater);
    expect(refused).toMatchObject({ ok: false });
    for (const change of [{ priority: "low" as const }, { address_line1: "Somewhere else" }, { scheduled_start: at(8, 8) }]) {
      const direct = await db.from("jobs").update(change).eq("id", heater).select("id");
      expect(direct.error?.code).toBe("42501");
    }
    expect(await setJobStatus(db, field, businessA, heater, "in_progress")).toMatchObject({ ok: true });
    const job_ = (await loadJob(users.ownerA.db, users.ownerA.id, businessA, heater)).job;
    expect(job_).toMatchObject({ status: "in_progress", priority: "high" });
    expect(new Date(job_?.scheduledStart ?? "").toISOString()).toBe(at(5, 8));
    expect(job_?.address.addressLine1).toBe("77 Depot Road");
  });

  it("another business cannot read this schedule, and never sees these jobs in its own", async () => {
    const { db, id: ownerB } = users.ownerB;
    await expect(loadSchedule(db, ownerB, businessA, from, to)).rejects.toThrow(/Forbidden/);
    id(await saveJob(db, ownerB, businessB, job({ title: "Job of B", customerId: customerB, scheduledStart: at(5, 9) })));
    const own = await loadSchedule(db, ownerB, businessB, from, to);
    expect(own.jobs.map((item) => item.title)).toEqual(["Job of B"]);
    expect(own.employees.map((employee) => employee.userId)).toEqual([ownerB]);
    expect((await db.from("jobs").select("id").eq("business_id", businessA)).data).toEqual([]);
    // And business A's owner does not see business B's job on the same day.
    const a = await loadSchedule(users.ownerA.db, users.ownerA.id, businessA, from, to);
    expect(a.jobs.some((item) => item.title === "Job of B")).toBe(false);
  });
});
