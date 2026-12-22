// @vitest-environment node
//
// Live tests for customer management. They call the same server-side helpers the app's
// server functions call, with database clients built as the server builds them (publishable
// key plus the signed-in person's token), so row level security applies. Two businesses and
// four accounts are created, then removed again.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@/integrations/supabase/types";
import {
  deleteCustomer,
  loadCustomer,
  loadCustomers,
  loadDashboard,
  registerBusinessOnce,
  saveCustomer,
  setCustomerActive,
} from "@/lib/data/business.server";
import { emptyCustomer, filterCustomers } from "@/lib/data/customers";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

type Db = SupabaseClient<Database>;
type UserName = "ownerA" | "managerA" | "fieldA" | "ownerB";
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

describe.skipIf(!configured)("customer management", () => {
  let admin: Db;
  const users = {} as Record<UserName, TestUser>;
  let businessA = "";
  let businessB = "";
  let bellamy = "";
  let priya = "";
  let customerB = "";
  let jobId = "";

  beforeAll(async () => {
    admin = createClient<Database>(url!, serviceKey!, options);
    for (const name of ["ownerA", "managerA", "fieldA", "ownerB"] as const) {
      const email = `hub-cust-${runId}-${name.toLowerCase()}@example.com`;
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
    businessA = (await registerBusinessOnce(users.ownerA.db, users.ownerA.id, business(`Cust A ${runId}`))).businessId;
    businessB = (await registerBusinessOnce(users.ownerB.db, users.ownerB.id, business(`Cust B ${runId}`))).businessId;
    const team = await admin.from("memberships").insert([
      { business_id: businessA, user_id: users.managerA.id, role: "office_manager", status: "active" },
      { business_id: businessA, user_id: users.fieldA.id, role: "field_employee", status: "active" },
    ]);
    if (team.error) throw team.error;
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

  it("empty workspace: the list is empty and an unknown customer is simply not found", async () => {
    const { db, id: userId } = users.ownerA;
    expect(await loadCustomers(db, userId, businessA)).toEqual({ isDemo: false, customers: [] });
    expect((await loadCustomer(db, userId, businessA, crypto.randomUUID())).customer).toBeNull();
    expect((await loadCustomer(db, userId, businessA, "not-an-id")).customer).toBeNull();
  });

  it("create and read: owners and office managers add customers with every supported field", async () => {
    bellamy = id(
      await saveCustomer(users.ownerA.db, users.ownerA.id, businessA, {
        name: "Chris Bellamy",
        company: "Bellamy Builders",
        email: "chris@bellamy.example",
        phone: "(555) 010-0158",
        addressLine1: "12 Mill Road",
        addressLine2: "Unit 4",
        city: "Hudson",
        state: "IA",
        postalCode: "50643",
        notes: "Gate code 4411",
      }),
    );
    priya = id(await saveCustomer(users.managerA.db, users.managerA.id, businessA, { ...emptyCustomer, name: "Priya Nair" }));

    const { customer } = await loadCustomer(users.managerA.db, users.managerA.id, businessA, bellamy);
    expect(customer).toEqual({
      id: bellamy,
      name: "Chris Bellamy",
      company: "Bellamy Builders",
      email: "chris@bellamy.example",
      phone: "(555) 010-0158",
      addressLine1: "12 Mill Road",
      addressLine2: "Unit 4",
      city: "Hudson",
      state: "IA",
      postalCode: "50643",
      notes: "Gate code 4411",
      isActive: true,
      jobs: [],
    });
    const stored = await admin.from("customers").select("business_id, created_by, customer_type").eq("id", bellamy).single();
    expect(stored.data).toEqual({ business_id: businessA, created_by: users.ownerA.id, customer_type: "commercial" });

    const list = await loadCustomers(users.ownerA.db, users.ownerA.id, businessA);
    expect(list.customers.map((item) => [item.name, item.company, item.isActive])).toEqual([
      ["Chris Bellamy", "Bellamy Builders", true],
      ["Priya Nair", "", true],
    ]);
  });

  it("update: changes are saved, and the business can never be changed through a record", async () => {
    const saved = await saveCustomer(
      users.managerA.db,
      users.managerA.id,
      businessA,
      { ...emptyCustomer, name: "Priya N. Nair", phone: "(555) 010-0133", notes: "Prefers mornings" },
      priya,
    );
    expect(saved).toEqual({ ok: true, id: priya });
    const { customer } = await loadCustomer(users.ownerA.db, users.ownerA.id, businessA, priya);
    expect(customer).toMatchObject({ name: "Priya N. Nair", company: "", phone: "(555) 010-0133", notes: "Prefers mornings" });

    const moved = await users.ownerA.db.from("customers").update({ business_id: businessB }).eq("id", priya).select("id");
    expect(moved.error).not.toBeNull();
  });

  it("deactivate and reactivate: the record is kept and the status filter finds it", async () => {
    const { db, id: userId } = users.ownerA;
    expect(await setCustomerActive(db, userId, businessA, priya, false)).toEqual({ ok: true, id: priya });
    const { customers } = await loadCustomers(db, userId, businessA);
    expect(filterCustomers(customers, "", "inactive").map((item) => item.id)).toEqual([priya]);
    expect(filterCustomers(customers, "", "active").map((item) => item.id)).toEqual([bellamy]);
    expect(filterCustomers(customers, "bellamy.example", "all").map((item) => item.id)).toEqual([bellamy]);
    expect((await loadCustomer(db, userId, businessA, priya)).customer?.isActive).toBe(false);

    expect(await setCustomerActive(db, userId, businessA, priya, true)).toEqual({ ok: true, id: priya });
    expect((await loadCustomer(db, userId, businessA, priya)).customer?.isActive).toBe(true);
  });

  it("jobs: a customer's jobs are listed, survive edits and deactivation, and block deletion", async () => {
    const { db, id: userId } = users.ownerA;
    const job = await db
      .from("jobs")
      // The database assigns the real job number; the generated types still ask for one.
      .insert({ business_id: businessA, customer_id: bellamy, title: "Kitchen sink rough-in", job_number: 0 })
      .select("id, job_number")
      .single();
    expect(job.error).toBeNull();
    jobId = job.data!.id;

    const before = await loadCustomer(db, userId, businessA, bellamy);
    expect(before.customer?.jobs).toEqual([
      { id: jobId, number: `J-${job.data!.job_number}`, title: "Kitchen sink rough-in", status: "new", scheduledFor: "" },
    ]);

    id(await saveCustomer(db, userId, businessA, { ...emptyCustomer, name: "Chris Bellamy", company: "Bellamy Builders LLC" }, bellamy));
    id(await setCustomerActive(db, userId, businessA, bellamy, false));
    const linked = await admin.from("jobs").select("customer_id, business_id").eq("id", jobId).single();
    expect(linked.data).toEqual({ customer_id: bellamy, business_id: businessA });
    expect((await loadDashboard(db, userId, businessA)).recentJobs[0]?.customer).toBe("Bellamy Builders LLC");

    const refused = await deleteCustomer(db, userId, businessA, bellamy);
    expect(refused).toEqual({
      ok: false,
      message: "This customer has jobs, so it can't be deleted. Deactivate the customer instead to keep the job history.",
    });
    expect((await admin.from("customers").select("id").eq("id", bellamy)).data).toHaveLength(1);
    expect((await admin.from("jobs").select("id").eq("id", jobId)).data).toHaveLength(1);
    id(await setCustomerActive(db, userId, businessA, bellamy, true));
  });

  it("permissions: a field employee sees only assigned jobs' customers and can change nothing", async () => {
    const { db, id: userId } = users.fieldA;
    expect((await loadCustomers(db, userId, businessA)).customers).toEqual([]);
    expect((await loadCustomer(db, userId, businessA, bellamy)).customer).toBeNull();

    const assigned = await users.ownerA.db
      .from("job_assignments")
      .insert({ business_id: businessA, job_id: jobId, user_id: userId });
    expect(assigned.error).toBeNull();
    expect((await loadCustomers(db, userId, businessA)).customers.map((item) => item.id)).toEqual([bellamy]);
    expect((await loadCustomer(db, userId, businessA, bellamy)).customer?.jobs).toHaveLength(1);
    expect((await loadCustomer(db, userId, businessA, priya)).customer).toBeNull();

    const refusal = { ok: false, message: "Only owners and office managers can change customers." };
    expect(await saveCustomer(db, userId, businessA, { ...emptyCustomer, name: "Sneaky" })).toEqual(refusal);
    expect(await saveCustomer(db, userId, businessA, { ...emptyCustomer, name: "Renamed" }, bellamy)).toEqual(refusal);
    expect(await setCustomerActive(db, userId, businessA, bellamy, false)).toEqual(refusal);
    expect(await deleteCustomer(db, userId, businessA, priya)).toEqual(refusal);

    // The database refuses the same things when asked directly, without the app's checks.
    expect((await db.from("customers").insert({ business_id: businessA, name: "Direct" }).select("id")).error).not.toBeNull();
    expect((await db.from("customers").update({ is_active: false }).eq("id", bellamy).select("id")).data).toEqual([]);
    expect((await db.from("customers").delete().eq("id", priya).select("id")).data).toEqual([]);
    const untouched = await admin.from("customers").select("id, is_active").eq("business_id", businessA).order("name");
    expect(untouched.data).toEqual([
      { id: bellamy, is_active: true },
      { id: priya, is_active: true },
    ]);
  });

  it("isolation: another business can neither see nor change these customers", async () => {
    const { db, id: userId } = users.ownerB;
    customerB = id(await saveCustomer(db, userId, businessB, { ...emptyCustomer, name: "Customer of B" }));

    // Naming business A is refused outright: no membership there.
    for (const attempt of [
      () => loadCustomers(db, userId, businessA),
      () => loadCustomer(db, userId, businessA, bellamy),
      () => saveCustomer(db, userId, businessA, { ...emptyCustomer, name: "Intruder" }),
      () => saveCustomer(db, userId, businessA, { ...emptyCustomer, name: "Taken over" }, bellamy),
      () => setCustomerActive(db, userId, businessA, bellamy, false),
      () => deleteCustomer(db, userId, businessA, priya),
    ]) {
      await expect(attempt()).rejects.toThrow(/Forbidden/);
    }

    // Naming their own business with A's customer finds nothing to read or change.
    const gone = { ok: false, message: "That customer no longer exists." };
    expect((await loadCustomer(db, userId, businessB, bellamy)).customer).toBeNull();
    expect(await saveCustomer(db, userId, businessB, { ...emptyCustomer, name: "Taken over" }, bellamy)).toEqual(gone);
    expect(await setCustomerActive(db, userId, businessB, bellamy, false)).toEqual(gone);
    expect(await deleteCustomer(db, userId, businessB, priya)).toEqual(gone);

    // And directly against the database.
    expect((await db.from("customers").select("id").in("id", [bellamy, priya])).data).toEqual([]);
    expect((await db.from("customers").update({ is_active: false }).eq("id", bellamy).select("id")).data).toEqual([]);

    expect((await loadCustomers(db, userId, businessB)).customers.map((item) => item.id)).toEqual([customerB]);
    const listA = await loadCustomers(users.ownerA.db, users.ownerA.id, businessA);
    expect(listA.customers.map((item) => item.id).sort()).toEqual([bellamy, priya].sort());
    expect((await loadCustomer(users.ownerA.db, users.ownerA.id, businessA, customerB)).customer).toBeNull();
    const intact = await admin.from("customers").select("name, is_active").eq("id", bellamy).single();
    expect(intact.data).toEqual({ name: "Bellamy Builders LLC", is_active: true });
  });

  it("delete: a customer without jobs can be deleted by a manager", async () => {
    expect(await deleteCustomer(users.managerA.db, users.managerA.id, businessA, priya)).toEqual({ ok: true, id: priya });
    expect((await loadCustomer(users.ownerA.db, users.ownerA.id, businessA, priya)).customer).toBeNull();
    expect(await deleteCustomer(users.managerA.db, users.managerA.id, businessA, priya)).toEqual({
      ok: false,
      message: "That customer no longer exists.",
    });
  });
});
