// @vitest-environment node
//
// Live tests for Job Costs phase 1: expenses, their permanent history, internal labor rates,
// labor entries and the private receipt storage. Every attempt goes straight at the database
// and the storage service as a real signed-in person, so only the database rules stand between
// them and the data. Two temporary businesses and their accounts are created and removed again;
// every other business is only counted, before and after.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { randomUUID } from "node:crypto";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const COST_TABLES = ["job_expenses", "job_expense_events", "labor_rates", "job_labor_entries", "job_labor_entry_events"] as const;
const WATCHED_TABLES = [
  "businesses", "memberships", "customers", "jobs", "job_assignments", "job_notes", "job_activity",
  "invitations", ...COST_TABLES,
] as const;
const BUCKET = "receipts";
// The first bytes of a JPEG file; storage does not look further than the declared type.
const jpeg = () => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);

type Row = Record<string, any>;
type Result = { data: unknown; error: { code?: string; message: string } | null };
type TestUser = { id: string; client: SupabaseClient };
type UserName = "ownerA" | "managerA" | "fieldA" | "fieldA2" | "ownerB" | "fieldB" | "outsider";

const rows = (result: Result): Row[] => {
  expect(result.error).toBeNull();
  return (result.data ?? []) as Row[];
};
const one = (result: Result): Row => {
  const list = rows(result);
  expect(list).toHaveLength(1);
  return list[0]!;
};
const expectDenied = (result: Result, code?: string) => {
  expect(result.error).not.toBeNull();
  if (code) expect(result.error?.code).toBe(code);
};

describe.skipIf(!configured)("database: job costs (expenses, receipts, labor)", () => {
  let admin: SupabaseClient;
  let anon: SupabaseClient;
  const users = {} as Record<UserName, TestUser>;
  const ids = { businessA: "", businessB: "", jobA1: "", jobA2: "", jobB1: "" };
  let othersBefore: Record<string, unknown> = {};
  const uploaded: string[] = [];

  /**
   * Row counts for the real businesses: every business with no temporary test account among
   * its members (other test suites may be running their own temporary businesses meanwhile).
   */
  let realBusinessIds: string[] = [];
  const findRealBusinesses = async () => {
    const testAccounts = rows(await admin.from("profiles").select("id").like("email", "hub-%")).map((row) => row["id"]);
    const testBusinesses = new Set(
      rows(await admin.from("memberships").select("business_id").in("user_id", testAccounts)).map((row) => row["business_id"]),
    );
    return rows(await admin.from("businesses").select("id"))
      .map((row) => row["id"] as string)
      .filter((id) => !testBusinesses.has(id));
  };
  const otherBusinessCounts = async () => {
    const counts: Record<string, unknown> = {};
    for (const table of WATCHED_TABLES) {
      const column = table === "businesses" ? "id" : "business_id";
      const result = await admin.from(table).select("*", { count: "exact", head: true }).in(column, realBusinessIds);
      expect(result.error).toBeNull();
      counts[table] = result.count ?? -1;
    }
    counts["business rows"] = rows(await admin.from("businesses").select("*").in("id", realBusinessIds).order("id"));
    counts["job rows"] = rows(await admin.from("jobs").select("*").in("business_id", realBusinessIds).order("id"));
    return counts;
  };

  const receiptPath = (business: string, job: string, expense: string) =>
    `${business}/${job}/${expense}/${randomUUID()}.jpg`;
  /** A direct upload by a signed-in person. No rule allows it any more: only the server stores receipts. */
  const upload = async (user: TestUser, path: string, contentType = "image/jpeg", body: Uint8Array = jpeg()) => {
    const result = await user.client.storage.from(BUCKET).upload(path, body, { contentType });
    if (!result.error) uploaded.push(path);
    return result;
  };
  /** What the app's server does after checking a photo: store it, marked with who it came from. */
  const serverStore = async (user: TestUser | null, path: string) => {
    const result = await admin.storage.from(BUCKET).upload(path, jpeg(), {
      contentType: "image/jpeg",
      ...(user ? { metadata: { uploaded_by: user.id } } : {}),
    });
    if (!result.error) uploaded.push(path);
    return result;
  };
  const mayAttach = async (user: TestUser, business: string, job: string, expense: string = randomUUID()) => {
    const result = await user.client.rpc("can_upload_receipt", { _business_id: business, _job_id: job, _expense_id: expense });
    expect(result.error).toBeNull();
    return result.data as boolean;
  };
  const expenseFields = (job: string, extra: Row = {}) => ({
    business_id: ids.businessA,
    job_id: job,
    vendor: "Harbor Supply",
    purchase_date: "2024-03-04",
    description: "Copper fittings",
    amount_cents: 4599,
    ...extra,
  });
  /** A field employee's normal path: upload the photo, then submit the expense that points at it. */
  const submitWithReceipt = async (user: TestUser, job: string, extra: Row = {}) => {
    const id = randomUUID();
    const path = receiptPath(ids.businessA, job, id);
    expect((await serverStore(user, path)).error).toBeNull();
    const row = one(
      await user.client.from("job_expenses").insert(expenseFields(job, { id, receipt_path: path, ...extra })).select(),
    );
    return { id, path, row };
  };
  const expenseRow = async (id: string) => one(await admin.from("job_expenses").select("*").eq("id", id));
  const events = async (id: string) =>
    rows(await admin.from("job_expense_events").select("*").eq("expense_id", id).order("created_at"));

  beforeAll(async () => {
    admin = createClient(url!, serviceKey!, options);
    anon = createClient(url!, publishableKey!, options);
    const names: UserName[] = ["ownerA", "managerA", "fieldA", "fieldA2", "ownerB", "fieldB", "outsider"];
    for (const name of names) {
      const email = `hub-cost-${runId}-${name.toLowerCase()}@example.com`;
      const password = `Pw-${runId}-${Math.random().toString(36).slice(2)}!`;
      const created = await admin.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { full_name: `Test ${name}` },
      });
      if (created.error) throw created.error;
      const client = createClient(url!, publishableKey!, options);
      const signedIn = await client.auth.signInWithPassword({ email, password });
      if (signedIn.error) throw signedIn.error;
      users[name] = { id: created.data.user.id, client };
    }

    for (const [key, owner, label] of [["businessA", users.ownerA, "A"], ["businessB", users.ownerB, "B"]] as const) {
      const registered = await owner.client.rpc("register_business", { _name: `Costs ${label} ${runId}` });
      if (registered.error) throw registered.error;
      ids[key] = registered.data as string;
    }
    realBusinessIds = await findRealBusinesses();
    expect(realBusinessIds).not.toContain(ids.businessA);
    expect(realBusinessIds).not.toContain(ids.businessB);
    othersBefore = await otherBusinessCounts();

    const team = await admin.from("memberships").insert([
      { business_id: ids.businessA, user_id: users.managerA.id, role: "office_manager", status: "active" },
      { business_id: ids.businessA, user_id: users.fieldA.id, role: "field_employee", status: "active" },
      { business_id: ids.businessA, user_id: users.fieldA2.id, role: "field_employee", status: "active" },
      { business_id: ids.businessB, user_id: users.fieldB.id, role: "field_employee", status: "active" },
    ]);
    if (team.error) throw team.error;

    const job = async (owner: TestUser, business: string, title: string, assignee: TestUser) => {
      const customer = one(await owner.client.from("customers").insert({ business_id: business, name: `${title} customer` }).select());
      const created = one(
        await owner.client.from("jobs").insert({ business_id: business, customer_id: customer["id"], title, job_number: 0 }).select(),
      );
      one(await owner.client.from("job_assignments").insert({ business_id: business, job_id: created["id"], user_id: assignee.id }).select());
      return created["id"] as string;
    };
    ids.jobA1 = await job(users.ownerA, ids.businessA, "Job A1", users.fieldA);
    ids.jobA2 = await job(users.ownerA, ids.businessA, "Job A2", users.fieldA2);
    ids.jobB1 = await job(users.ownerB, ids.businessB, "Job B1", users.fieldB);
  }, 180_000);

  afterAll(async () => {
    if (!admin) return;
    // Receipt files are not rows of the business, so they are removed by name.
    for (let index = 0; index < uploaded.length; index += 50) {
      await admin.storage.from(BUCKET).remove(uploaded.slice(index, index + 50));
    }
    const businessIds = [ids.businessA, ids.businessB].filter(Boolean);
    if (businessIds.length > 0) {
      expect((await admin.from("businesses").delete().in("id", businessIds)).error).toBeNull();
      for (const table of COST_TABLES) {
        const left = await admin.from(table).select("id", { count: "exact", head: true }).in("business_id", businessIds);
        expect(left.count).toBe(0);
      }
      for (const business of businessIds) {
        const left = await admin.schema("storage").from("objects").select("id", { count: "exact", head: true })
          .eq("bucket_id", BUCKET).like("name", `${business}/%`);
        if (!left.error) expect(left.count).toBe(0);
      }
    }
    for (const user of Object.values(users)) {
      expect((await admin.auth.admin.deleteUser(user.id)).error).toBeNull();
    }
  }, 180_000);

  it("signed-out visitors and non-members reach none of the cost tables or receipts", async () => {
    for (const table of COST_TABLES) {
      expectDenied(await anon.from(table).select("id").limit(1), "42501");
      expect(rows(await users.outsider.client.from(table).select("id"))).toHaveLength(0);
    }
    const path = receiptPath(ids.businessA, ids.jobA1, randomUUID());
    expect((await anon.storage.from(BUCKET).upload(path, jpeg(), { contentType: "image/jpeg" })).error).not.toBeNull();
    expect((await upload(users.outsider, path)).error).not.toBeNull();
    expectDenied(await users.outsider.client.from("job_expenses").insert(expenseFields(ids.jobA1)).select(), "42501");
  });

  it("field employee: a receipt photo is required, and it must be their own upload for that expense", async () => {
    const field = users.fieldA.client;
    expectDenied(await field.from("job_expenses").insert(expenseFields(ids.jobA1)).select(), "TC101");

    const id = randomUUID();
    const missing = receiptPath(ids.businessA, ids.jobA1, id);
    expectDenied(await field.from("job_expenses").insert(expenseFields(ids.jobA1, { id, receipt_path: missing })).select(), "TC102");

    // A file stored for a manager in that expense's folder does not count as the employee's receipt.
    expect((await serverStore(users.managerA, missing)).error).toBeNull();
    expectDenied(await field.from("job_expenses").insert(expenseFields(ids.jobA1, { id, receipt_path: missing })).select(), "TC102");
    // A file that did not come through the server's check counts for nobody, managers included.
    const unchecked = randomUUID();
    const uncheckedPath = receiptPath(ids.businessA, ids.jobA1, unchecked);
    expect((await serverStore(null, uncheckedPath)).error).toBeNull();
    for (const user of [users.fieldA, users.managerA]) {
      expectDenied(
        await user.client.from("job_expenses").insert(expenseFields(ids.jobA1, { id: unchecked, receipt_path: uncheckedPath })).select(),
        "TC102",
      );
    }

    // A receipt filed under another expense or job cannot be reused.
    const other = await submitWithReceipt(users.fieldA, ids.jobA1);
    expectDenied(
      await field.from("job_expenses").insert(expenseFields(ids.jobA1, { id: randomUUID(), receipt_path: other.path })).select(),
      "23514",
    );
    expect(other.row).toMatchObject({
      status: "submitted", submitted_by: users.fieldA.id, manager_submitted: false,
      reviewed_by: null, reviewed_at: null, original_approved: null, amount_cents: 4599,
    });
    const history = await events(other.id);
    expect(history.map((event) => event["event_type"])).toEqual(["submitted"]);
    expect(history[0]).toMatchObject({ actor_id: users.fieldA.id, business_id: ids.businessA });
  });

  it("field employee: cannot choose a status, a submitter or a reviewer, or use an unassigned or foreign job", async () => {
    const field = users.fieldA.client;
    const id = randomUUID();
    const path = receiptPath(ids.businessA, ids.jobA1, id);
    expect(await mayAttach(users.fieldA, ids.businessA, ids.jobA1, id)).toBe(true);
    expect((await upload(users.fieldA, path)).error).not.toBeNull();
    expect((await serverStore(users.fieldA, path)).error).toBeNull();
    const base = expenseFields(ids.jobA1, { id, receipt_path: path });
    for (const forged of [
      { status: "approved" },
      { submitted_by: users.ownerA.id },
      { reviewed_by: users.ownerA.id, reviewed_at: new Date().toISOString() },
      { manager_submitted: true },
      { original_approved: { amount_cents: 1 } },
    ]) {
      expectDenied(await field.from("job_expenses").insert({ ...base, ...forged }).select(), "42501");
    }

    // Job A2 is not assigned to this employee: neither the photo nor the expense is accepted.
    const unassigned = receiptPath(ids.businessA, ids.jobA2, randomUUID());
    expect((await upload(users.fieldA, unassigned)).error).not.toBeNull();
    expect(await mayAttach(users.fieldA, ids.businessA, ids.jobA2)).toBe(false);
    expect(await mayAttach(users.fieldA, ids.businessB, ids.jobB1)).toBe(false);
    expect(await mayAttach(users.fieldA, ids.businessA, ids.jobB1)).toBe(false);
    expect(await mayAttach(users.ownerB, ids.businessA, ids.jobA1)).toBe(false);
    expect(await mayAttach(users.outsider, ids.businessA, ids.jobA1)).toBe(false);
    expect(await mayAttach(users.managerA, ids.businessA, ids.jobA2)).toBe(true);
    expect((await anon.rpc("can_upload_receipt", { _business_id: ids.businessA, _job_id: ids.jobA1, _expense_id: randomUUID() })).error).not.toBeNull();
    expectDenied(await field.from("job_expenses").insert(expenseFields(ids.jobA2)).select(), "42501");

    // Another business, and a job filed under the wrong business.
    expect((await upload(users.fieldA, receiptPath(ids.businessB, ids.jobB1, randomUUID()))).error).not.toBeNull();
    expect((await upload(users.fieldA, receiptPath(ids.businessA, ids.jobB1, randomUUID()))).error).not.toBeNull();
    expectDenied(await field.from("job_expenses").insert(expenseFields(ids.jobB1, { business_id: ids.businessB })).select(), "42501");
    expectDenied(await field.from("job_expenses").insert(expenseFields(ids.jobB1)).select());

    // Amounts and dates are bounded.
    for (const bad of [{ amount_cents: 0 }, { amount_cents: -5 }, { amount_cents: 100000001 }, { vendor: "  " }]) {
      expectDenied(await field.from("job_expenses").insert({ ...base, ...bad }).select(), "23514");
    }
    expectDenied(await field.from("job_expenses").insert({ ...base, purchase_date: "2999-01-01" }).select(), "TC107");
    expect(one(await field.from("job_expenses").insert(base).select())["status"]).toBe("submitted");
  });

  it("owners and office managers: approved on saving; without a receipt only with a recorded explanation", async () => {
    for (const manager of [users.ownerA, users.managerA]) {
      const fields = expenseFields(ids.jobA2, { category: "other", amount_cents: 12000 });
      expectDenied(await manager.client.from("job_expenses").insert(fields).select(), "TC103");
      expectDenied(await manager.client.from("job_expenses").insert({ ...fields, no_receipt_reason: "   " }).select(), "TC103");
      const row = one(
        await manager.client.from("job_expenses").insert({ ...fields, no_receipt_reason: "Paid cash at the counter, no receipt given" }).select(),
      );
      expect(row).toMatchObject({
        status: "approved", manager_submitted: true, submitted_by: manager.id, reviewed_by: manager.id,
        receipt_path: null, no_receipt_reason: "Paid cash at the counter, no receipt given", category: "other",
      });
      expect(row["reviewed_at"]).not.toBeNull();
      expect(row["original_approved"]).toMatchObject({
        amount_cents: 12000, vendor: "Harbor Supply", approved_by: manager.id,
        no_receipt_reason: "Paid cash at the counter, no receipt given",
      });
      const history = await events(row["id"]);
      expect(history.map((event) => event["event_type"])).toEqual(["auto_approved"]);
      expect(history[0]).toMatchObject({
        actor_id: manager.id,
        details: { recorded_without_receipt: true, no_receipt_reason: "Paid cash at the counter, no receipt given" },
      });
      // The explanation cannot be rewritten afterwards.
      one(await manager.client.from("job_expenses").update({ no_receipt_reason: "changed" }).eq("id", row["id"]).select());
      expect((await expenseRow(row["id"]))["no_receipt_reason"]).toBe("Paid cash at the counter, no receipt given");
    }
    const withReceipt = await submitWithReceipt(users.managerA, ids.jobA1, { no_receipt_reason: "not needed" });
    expect(withReceipt.row).toMatchObject({ status: "approved", receipt_path: withReceipt.path, no_receipt_reason: null });
    // A field employee can never use an explanation in place of a photo.
    expectDenied(
      await users.fieldA.client.from("job_expenses").insert(expenseFields(ids.jobA1, { no_receipt_reason: "Lost it" })).select(),
      "TC101",
    );
    // A manager cannot point an expense at a photo that does not exist.
    const id = randomUUID();
    expectDenied(
      await users.ownerA.client.from("job_expenses")
        .insert(expenseFields(ids.jobA1, { id, receipt_path: receiptPath(ids.businessA, ids.jobA1, id) })).select(),
      "TC102",
    );
  });

  it("visibility: employees see only their own expenses; history, rates and labor are for managers", async () => {
    const mine = rows(await users.fieldA.client.from("job_expenses").select("id, submitted_by, business_id"));
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((row) => row["submitted_by"] === users.fieldA.id && row["business_id"] === ids.businessA)).toBe(true);
    // Not a colleague's, not a manager's on the same job, and nothing from the other business.
    expect(rows(await users.fieldA2.client.from("job_expenses").select("id"))).toHaveLength(0);
    expect(rows(await users.fieldB.client.from("job_expenses").select("id"))).toHaveLength(0);
    expect(rows(await users.ownerB.client.from("job_expenses").select("id"))).toHaveLength(0);

    const all = rows(await admin.from("job_expenses").select("id").eq("business_id", ids.businessA));
    for (const manager of [users.ownerA, users.managerA]) {
      expect(rows(await manager.client.from("job_expenses").select("id"))).toHaveLength(all.length);
      expect(rows(await manager.client.from("job_expense_events").select("id")).length).toBeGreaterThanOrEqual(all.length);
    }
    for (const user of [users.fieldA, users.fieldA2, users.ownerB, users.fieldB]) {
      for (const table of ["job_expense_events", "labor_rates", "job_labor_entries", "job_labor_entry_events"] as const) {
        expect(rows(await user.client.from(table).select("id"))).toHaveLength(0);
      }
    }
  });

  it("review: rejection needs a reason, the employee fixes and resubmits, and only managers decide", async () => {
    const { id } = await submitWithReceipt(users.fieldA, ids.jobA1);
    const asField = users.fieldA.client.from("job_expenses");
    const asManager = users.managerA.client.from("job_expenses");

    // The employee cannot approve or reject, and a colleague or another business cannot touch it.
    expectDenied(await asField.update({ status: "approved" }).eq("id", id).select(), "42501");
    expectDenied(await asField.update({ status: "rejected", rejection_reason: "x" }).eq("id", id).select(), "42501");
    expect(rows(await users.fieldA2.client.from("job_expenses").update({ amount_cents: 1 }).eq("id", id).select())).toHaveLength(0);
    expect(rows(await users.ownerB.client.from("job_expenses").update({ status: "approved" }).eq("id", id).select())).toHaveLength(0);

    expectDenied(await asManager.update({ status: "rejected" }).eq("id", id).select(), "TC104");
    expectDenied(await asManager.update({ status: "rejected", rejection_reason: "   " }).eq("id", id).select(), "TC104");
    const rejected = one(await asManager.update({ status: "rejected", rejection_reason: "Wrong job" }).eq("id", id).select());
    expect(rejected).toMatchObject({ status: "rejected", rejection_reason: "Wrong job", reviewed_by: users.managerA.id });

    // The employee sees the status and the reason, corrects the amount, and it goes back for review.
    expect(one(await asField.select("status, rejection_reason").eq("id", id))).toEqual({ status: "rejected", rejection_reason: "Wrong job" });
    const resubmitted = one(await asField.update({ amount_cents: 5100 }).eq("id", id).select());
    expect(resubmitted).toMatchObject({ status: "submitted", amount_cents: 5100, rejection_reason: null, reviewed_by: null, reviewed_at: null });

    const approved = one(await users.ownerA.client.from("job_expenses").update({ status: "approved" }).eq("id", id).select());
    expect(approved).toMatchObject({ status: "approved", reviewed_by: users.ownerA.id, no_receipt_reason: null });
    expect(approved["original_approved"]).toMatchObject({ amount_cents: 5100, approved_by: users.ownerA.id, no_receipt_reason: null });

    const history = await events(id);
    expect(history.map((event) => event["event_type"])).toEqual(["submitted", "rejected", "resubmitted", "approved"]);
    expect(history[1]).toMatchObject({ actor_id: users.managerA.id, details: { reason: "Wrong job" } });
    expect(history[2]).toMatchObject({
      actor_id: users.fieldA.id,
      details: { previous_rejection_reason: "Wrong job", changes: { amount_cents: { from: 4599, to: 5100 } } },
    });
    expect(history[3]).toMatchObject({ actor_id: users.ownerA.id, details: { approved_without_receipt: false } });
  });

  it("approved expenses: corrections keep the first approved values and a full history", async () => {
    const { id, path } = await submitWithReceipt(users.fieldA, ids.jobA1);
    const asManager = users.managerA.client.from("job_expenses");
    one(await asManager.update({ status: "approved" }).eq("id", id).select());
    const original = (await expenseRow(id))["original_approved"];

    // The employee can no longer change it in any way.
    expect(rows(await users.fieldA.client.from("job_expenses").update({ amount_cents: 1 }).eq("id", id).select())).toHaveLength(0);

    const corrected = one(await users.ownerA.client.from("job_expenses").update({ amount_cents: 4000, vendor: "Mill Hardware" }).eq("id", id).select());
    expect(corrected).toMatchObject({ status: "approved", amount_cents: 4000, vendor: "Mill Hardware", reviewed_by: users.managerA.id });
    expect(corrected["original_approved"]).toEqual(original);
    expect(original).toMatchObject({ amount_cents: 4599, vendor: "Harbor Supply", receipt_path: path });

    // The stored first values cannot be rewritten, the receipt cannot be replaced or removed,
    // and an approved expense cannot be sent back to "submitted".
    expectDenied(await asManager.update({ original_approved: { amount_cents: 1 } }).eq("id", id).select(), "42501");
    const replacement = receiptPath(ids.businessA, ids.jobA1, id);
    expect((await upload(users.managerA, replacement)).error).not.toBeNull();
    expect(await mayAttach(users.managerA, ids.businessA, ids.jobA1, id)).toBe(false);
    expect(await mayAttach(users.fieldA, ids.businessA, ids.jobA1, id)).toBe(false);
    expectDenied(await asManager.update({ receipt_path: replacement }).eq("id", id).select(), "TC108");
    expectDenied(await asManager.update({ receipt_path: null }).eq("id", id).select(), "TC108");
    expectDenied(await asManager.update({ status: "submitted" }).eq("id", id).select(), "TC106");
    expectDenied(await asManager.update({ reviewed_by: users.ownerA.id }).eq("id", id).select(), "42501");

    const history = await events(id);
    expect(history.map((event) => event["event_type"])).toEqual(["submitted", "approved", "corrected"]);
    expect(history[2]).toMatchObject({
      actor_id: users.ownerA.id,
      details: { changes: { amount_cents: { from: 4599, to: 4000 }, vendor: { from: "Harbor Supply", to: "Mill Hardware" } } },
    });
  });

  it("voiding: an approved expense is voided with a reason by a manager, never rejected, and stays on record", async () => {
    const { id } = await submitWithReceipt(users.fieldA, ids.jobA1, { amount_cents: 7000 });
    const pending = await submitWithReceipt(users.fieldA, ids.jobA1);
    const asManager = users.managerA.client.from("job_expenses");
    one(await asManager.update({ status: "approved" }).eq("id", id).select());
    one(await users.ownerA.client.from("job_expenses").update({ amount_cents: 6500 }).eq("id", id).select());
    const before = await expenseRow(id);
    const approvedTotal = async () =>
      rows(await users.ownerA.client.from("job_expenses").select("amount_cents").eq("job_id", ids.jobA1).eq("status", "approved"))
        .reduce((sum, row) => sum + (row["amount_cents"] as number), 0);
    const totalBefore = await approvedTotal();

    // An approved expense cannot be turned into Rejected, with or without a reason.
    expectDenied(await asManager.update({ status: "rejected", rejection_reason: "Entered twice" }).eq("id", id).select(), "TC106");
    // Only an approved expense can be voided, and only with a reason.
    expectDenied(await asManager.update({ status: "voided", void_reason: "x" }).eq("id", pending.id).select(), "TC106");
    expectDenied(await asManager.update({ status: "voided" }).eq("id", id).select(), "TC109");
    expectDenied(await asManager.update({ status: "voided", void_reason: "   " }).eq("id", id).select(), "TC109");
    expectDenied(await asManager.update({ status: "voided", void_reason: "x", amount_cents: 1 }).eq("id", id).select(), "TC108");
    // Not the employee who submitted it, a colleague or another business.
    expect(rows(await users.fieldA.client.from("job_expenses").update({ status: "voided", void_reason: "x" }).eq("id", id).select())).toHaveLength(0);
    expect(rows(await users.fieldA2.client.from("job_expenses").update({ status: "voided", void_reason: "x" }).eq("id", id).select())).toHaveLength(0);
    expect(rows(await users.ownerB.client.from("job_expenses").update({ status: "voided", void_reason: "x" }).eq("id", id).select())).toHaveLength(0);
    expectDenied(await asManager.update({ voided_by: users.ownerA.id }).eq("id", id).select(), "42501");
    expect(await expenseRow(id)).toEqual(before);

    const voided = one(await asManager.update({ status: "voided", void_reason: "Entered twice" }).eq("id", id).select());
    expect(voided).toMatchObject({
      status: "voided", void_reason: "Entered twice", voided_by: users.managerA.id,
      amount_cents: 6500, reviewed_by: before["reviewed_by"], reviewed_at: before["reviewed_at"],
    });
    expect(voided["voided_at"]).not.toBeNull();
    expect(voided["original_approved"]).toEqual(before["original_approved"]);
    expect(voided["original_approved"]).toMatchObject({ amount_cents: 7000 });

    // It no longer counts toward approved totals, but it and its history are still there.
    expect(await approvedTotal()).toBe(totalBefore - 6500);
    expect(one(await users.fieldA.client.from("job_expenses").select("status").eq("id", id))).toEqual({ status: "voided" });
    const history = await events(id);
    expect(history.map((event) => event["event_type"])).toEqual(["submitted", "approved", "corrected", "voided"]);
    expect(history[3]).toMatchObject({
      actor_id: users.managerA.id,
      details: { reason: "Entered twice", values: { amount_cents: 6500 }, original_approved: { amount_cents: 7000 } },
    });

    // Voided is final for everyone.
    for (const change of [{ status: "approved" }, { status: "submitted" }, { amount_cents: 1 }, { void_reason: "other" }]) {
      expectDenied(await users.ownerA.client.from("job_expenses").update(change).eq("id", id).select(), "TC106");
    }
    expect(rows(await users.fieldA.client.from("job_expenses").update({ amount_cents: 1 }).eq("id", id).select())).toHaveLength(0);
    expectDenied(await users.ownerA.client.from("job_expenses").delete().eq("id", id).select(), "42501");
    expectDenied(await admin.from("job_expenses").update({ status: "approved" }).eq("id", id).select(), "42501");
    expect(await events(id)).toEqual(history);
  });

  it("an employee expense whose receipt is missing is approved only with an explanation, kept in the history", async () => {
    const { id, path } = await submitWithReceipt(users.fieldA, ids.jobA1);
    // The photo disappears (only a project administrator can do this; no app role can).
    expect((await admin.storage.from(BUCKET).remove([path])).error).toBeNull();
    const asManager = users.managerA.client.from("job_expenses");

    expectDenied(await asManager.update({ status: "approved" }).eq("id", id).select(), "TC103");
    expectDenied(await asManager.update({ status: "approved", no_receipt_reason: "  " }).eq("id", id).select(), "TC103");
    expect((await expenseRow(id))["status"]).toBe("submitted");

    const approved = one(
      await asManager.update({ status: "approved", no_receipt_reason: "Receipt lost; confirmed with the supplier" }).eq("id", id).select(),
    );
    expect(approved).toMatchObject({ status: "approved", no_receipt_reason: "Receipt lost; confirmed with the supplier" });
    expect(approved["original_approved"]).toMatchObject({ no_receipt_reason: "Receipt lost; confirmed with the supplier" });
    const history = await events(id);
    expect(history.at(-1)).toMatchObject({
      event_type: "approved",
      actor_id: users.managerA.id,
      details: { approved_without_receipt: true, no_receipt_reason: "Receipt lost; confirmed with the supplier" },
    });
    // The explanation cannot be edited afterwards.
    one(await asManager.update({ no_receipt_reason: "changed" }).eq("id", id).select());
    expect((await expenseRow(id))["no_receipt_reason"]).toBe("Receipt lost; confirmed with the supplier");

    // An explanation is ignored when the receipt is on file, and never needed for a manager's own expense.
    const withReceipt = await submitWithReceipt(users.fieldA, ids.jobA1);
    const plain = one(await asManager.update({ status: "approved", no_receipt_reason: "not needed" }).eq("id", withReceipt.id).select());
    expect(plain["no_receipt_reason"]).toBeNull();
  });

  it("expenses and their history are permanent: no deletes, no rewrites, not even with the server key", async () => {
    const { id } = await submitWithReceipt(users.fieldA, ids.jobA1);
    const before = await expenseRow(id);
    const historyBefore = await events(id);

    for (const user of [users.fieldA, users.managerA, users.ownerA]) {
      expectDenied(await user.client.from("job_expenses").delete().eq("id", id).select(), "42501");
      expectDenied(await user.client.from("job_expense_events").delete().eq("expense_id", id).select(), "42501");
      expectDenied(await user.client.from("job_expense_events").update({ details: {} }).eq("expense_id", id).select(), "42501");
      expectDenied(
        await user.client.from("job_expense_events")
          .insert({ business_id: ids.businessA, expense_id: id, actor_id: user.id, event_type: "approved" }).select(),
        "42501",
      );
      for (const moved of [{ business_id: ids.businessB }, { job_id: ids.jobA2 }, { submitted_by: users.fieldA2.id }, { created_at: "2020-01-01" }]) {
        expectDenied(await user.client.from("job_expenses").update(moved).eq("id", id).select(), "42501");
      }
    }
    // The server's administrative key is refused by the same guards.
    expectDenied(await admin.from("job_expenses").delete().eq("id", id).select(), "42501");
    expectDenied(await admin.from("job_expenses").update({ amount_cents: 1 }).eq("id", id).select(), "42501");
    expectDenied(await admin.from("job_expenses").insert(expenseFields(ids.jobA1, { submitted_by: users.ownerA.id })).select(), "42501");
    expectDenied(await admin.from("job_expense_events").delete().eq("expense_id", id).select(), "42501");
    expectDenied(await admin.from("job_expense_events").update({ details: {} }).eq("expense_id", id).select(), "42501");

    expect(await expenseRow(id)).toEqual(before);
    expect(await events(id)).toEqual(historyBefore);

    // A job with costs and a person with costs cannot be deleted; nothing is written to job activity.
    expectDenied(await users.ownerA.client.from("jobs").delete().eq("id", ids.jobA1).select(), "23503");
    expectDenied(
      await users.ownerA.client.from("memberships").delete().eq("business_id", ids.businessA).eq("user_id", users.fieldA.id).select(),
      "23503",
    );
    const activity = rows(await admin.from("job_activity").select("event_type, details").eq("business_id", ids.businessA));
    expect(activity.every((entry) => ["job_created", "assignment_added"].includes(entry["event_type"]))).toBe(true);
    expect(JSON.stringify(activity)).not.toMatch(/amount|cents|expense|rate/i);
  });

  it("receipts: private, readable by managers and the uploader only, never overwritten or deleted", async () => {
    const { id, path } = await submitWithReceipt(users.fieldA, ids.jobA1);
    const folder = `${ids.businessA}/${ids.jobA1}/${id}`;
    const bucket = (user: TestUser) => user.client.storage.from(BUCKET);

    // No public address.
    const open = await fetch(`${url}/storage/v1/object/public/${BUCKET}/${path}`);
    expect(open.ok).toBe(false);
    expect((await anon.storage.from(BUCKET).download(path)).error).not.toBeNull();
    expect((await anon.storage.from(BUCKET).createSignedUrl(path, 60)).error).not.toBeNull();

    for (const reader of [users.fieldA, users.managerA, users.ownerA]) {
      const file = await bucket(reader).download(path);
      expect(file.error).toBeNull();
      expect(file.data?.size).toBe(jpeg().length);
    }
    // A short-lived link works for someone allowed to see the receipt.
    const link = await bucket(users.managerA).createSignedUrl(path, 60);
    expect(link.error).toBeNull();
    expect((await fetch(link.data!.signedUrl)).status).toBe(200);

    for (const stranger of [users.fieldA2, users.ownerB, users.fieldB, users.outsider]) {
      expect((await bucket(stranger).download(path)).error).not.toBeNull();
      expect((await bucket(stranger).createSignedUrl(path, 60)).error).not.toBeNull();
      expect((await bucket(stranger).list(folder)).data ?? []).toHaveLength(0);
      expect((await bucket(stranger).list(ids.businessA)).data ?? []).toHaveLength(0);
      // Removing reports nothing removed, and overwriting or moving is refused.
      expect((await bucket(stranger).remove([path])).data ?? []).toHaveLength(0);
      expect((await bucket(stranger).upload(path, jpeg(), { contentType: "image/jpeg", upsert: true })).error).not.toBeNull();
      expect((await bucket(stranger).move(path, receiptPath(ids.businessB, ids.jobB1, randomUUID()))).error).not.toBeNull();
    }
    // The other business's owner cannot plant a file in this business, nor copy one out.
    expect((await upload(users.ownerB, receiptPath(ids.businessA, ids.jobA1, randomUUID()))).error).not.toBeNull();
    expect((await bucket(users.ownerB).copy(path, receiptPath(ids.businessB, ids.jobB1, randomUUID()))).error).not.toBeNull();

    // Even the uploader and the managers cannot overwrite, move or delete a stored receipt.
    for (const member of [users.fieldA, users.managerA, users.ownerA]) {
      expect((await bucket(member).upload(path, jpeg(), { contentType: "image/jpeg", upsert: true })).error).not.toBeNull();
      expect((await bucket(member).remove([path])).data ?? []).toHaveLength(0);
      expect((await bucket(member).move(path, receiptPath(ids.businessA, ids.jobA1, id))).error).not.toBeNull();
    }
    expect((await admin.storage.from(BUCKET).download(path)).error).toBeNull();

    // Nobody uploads to the receipts storage directly any more, whatever their role.
    for (const member of [users.fieldA, users.managerA, users.ownerA]) {
      expect((await upload(member, receiptPath(ids.businessA, ids.jobA1, randomUUID()))).error).not.toBeNull();
    }
    // An employee cannot attach a photo to a colleague's or a manager's expense.
    const managers = one(
      await users.ownerA.client.from("job_expenses").insert(expenseFields(ids.jobA1, { no_receipt_reason: "Paid cash" })).select(),
    );
    expect(await mayAttach(users.fieldA, ids.businessA, ids.jobA1, managers["id"])).toBe(false);
    expect(await mayAttach(users.ownerA, ids.businessA, ids.jobA1, managers["id"])).toBe(true);
  }, 60_000); // dozens of storage requests

  it("deactivated members lose expenses, uploads and their own receipts at once", async () => {
    const { id, path } = await submitWithReceipt(users.fieldA, ids.jobA1);
    const setStatus = async (status: string) =>
      expect(
        (await admin.from("memberships").update({ status }).eq("business_id", ids.businessA).eq("user_id", users.fieldA.id)).error,
      ).toBeNull();
    await setStatus("inactive");
    try {
      expect(rows(await users.fieldA.client.from("job_expenses").select("id"))).toHaveLength(0);
      expect(rows(await users.fieldA.client.from("job_expenses").update({ amount_cents: 2 }).eq("id", id).select())).toHaveLength(0);
      expect((await users.fieldA.client.storage.from(BUCKET).download(path)).error).not.toBeNull();
      expect((await upload(users.fieldA, receiptPath(ids.businessA, ids.jobA1, randomUUID()))).error).not.toBeNull();
      expect(await mayAttach(users.fieldA, ids.businessA, ids.jobA1)).toBe(false);
      expectDenied(await users.fieldA.client.from("job_expenses").insert(expenseFields(ids.jobA1)).select(), "42501");
    } finally {
      await setStatus("active");
    }
    expect(rows(await users.fieldA.client.from("job_expenses").select("id").eq("id", id))).toHaveLength(1);
  });

  it("labor: refused until a rate exists, the rate is copied in, and every change is on permanent record", async () => {
    const entry = (extra: Row = {}) => ({
      business_id: ids.businessA, job_id: ids.jobA1, user_id: users.fieldA.id, work_date: "2024-01-10", hours: 8, ...extra,
    });
    const rate = (extra: Row = {}) => ({
      business_id: ids.businessA, user_id: users.fieldA.id, hourly_cost_cents: 2500, effective_from: "2024-01-01", ...extra,
    });
    const asManager = users.managerA.client;

    // No rate yet: refused, never recorded at zero.
    expectDenied(await asManager.from("job_labor_entries").insert(entry()).select(), "TC105");
    expect(rows(await admin.from("job_labor_entries").select("id").eq("business_id", ids.businessA))).toHaveLength(0);

    // Field employees and other businesses can neither set rates nor record labor.
    for (const user of [users.fieldA, users.fieldA2, users.ownerB]) {
      expectDenied(await user.client.from("labor_rates").insert(rate()).select(), "42501");
      expectDenied(await user.client.from("job_labor_entries").insert(entry()).select(), "42501");
    }
    for (const bad of [{ hourly_cost_cents: 0 }, { hourly_cost_cents: -1 }, { hourly_cost_cents: 100001 }]) {
      expectDenied(await asManager.from("labor_rates").insert(rate(bad)).select(), "23514");
    }
    // A rate only for someone on this business's team.
    expectDenied(await asManager.from("labor_rates").insert(rate({ user_id: users.fieldB.id })).select(), "23503");
    expectDenied(await asManager.from("labor_rates").insert(rate({ created_by: users.ownerA.id })).select(), "42501");

    // Office manager sets the rate; the owner sees it.
    const first = one(await asManager.from("labor_rates").insert(rate()).select());
    expect(first).toMatchObject({ hourly_cost_cents: 2500, created_by: users.managerA.id });
    expect(rows(await users.ownerA.client.from("labor_rates").select("id"))).toHaveLength(1);

    // A day before the rate starts there is still no rate: refused.
    expectDenied(await asManager.from("job_labor_entries").insert(entry({ work_date: "2023-12-31" })).select(), "TC105");
    // The browser cannot supply its own rate or cost.
    expectDenied(await asManager.from("job_labor_entries").insert(entry({ hourly_cost_cents: 1 })).select(), "42501");
    expectDenied(await asManager.from("job_labor_entries").insert(entry({ cost_cents: 1 })).select(), "42501");
    for (const bad of [{ hours: 0 }, { hours: -1 }, { hours: 24.5 }]) {
      expectDenied(await asManager.from("job_labor_entries").insert(entry(bad)).select(), "23514");
    }
    expectDenied(await asManager.from("job_labor_entries").insert(entry({ work_date: "2999-01-01" })).select(), "TC107");
    expectDenied(await asManager.from("job_labor_entries").insert(entry({ user_id: users.fieldB.id })).select());
    expectDenied(await asManager.from("job_labor_entries").insert(entry({ job_id: ids.jobB1 })).select());

    const saved = one(await asManager.from("job_labor_entries").insert(entry()).select());
    expect(saved).toMatchObject({ hours: 8, hourly_cost_cents: 2500, cost_cents: 20000, entered_by: users.managerA.id });
    expectDenied(await asManager.from("job_labor_entries").insert(entry()).select(), "23505");

    // A new rate from February: January's entry keeps its cost, February's uses the new rate.
    one(await users.ownerA.client.from("labor_rates").insert(rate({ hourly_cost_cents: 3000, effective_from: "2024-02-01" })).select());
    expect(one(await admin.from("job_labor_entries").select("*").eq("id", saved["id"]))).toMatchObject({ hourly_cost_cents: 2500, cost_cents: 20000 });
    const february = one(await users.ownerA.client.from("job_labor_entries").insert(entry({ work_date: "2024-02-05", hours: 2.5 })).select());
    expect(february).toMatchObject({ hourly_cost_cents: 3000, cost_cents: 7500 });

    // A correction needs a reason, keeps the copied rate, and cannot write the rate or cost.
    expectDenied(await asManager.from("job_labor_entries").update({ hours: 4 }).eq("id", saved["id"]).select(), "TC110");
    expectDenied(await asManager.from("job_labor_entries").update({ hours: 4, change_reason: "  " }).eq("id", saved["id"]).select(), "TC110");
    const fewer = one(
      await users.ownerA.client.from("job_labor_entries").update({ hours: 4, change_reason: "Left at noon" }).eq("id", saved["id"]).select(),
    );
    expect(fewer).toMatchObject({ hours: 4, hourly_cost_cents: 2500, cost_cents: 10000, change_reason: null, entered_by: users.managerA.id });
    // The reason of an earlier correction is never reused for the next one.
    expectDenied(await asManager.from("job_labor_entries").update({ hours: 5 }).eq("id", saved["id"]).select(), "TC110");
    expectDenied(await asManager.from("job_labor_entries").update({ cost_cents: 1 }).eq("id", saved["id"]).select(), "42501");
    expectDenied(await asManager.from("job_labor_entries").update({ user_id: users.fieldA2.id }).eq("id", saved["id"]).select(), "42501");
    expect(rows(await users.fieldA.client.from("job_labor_entries").update({ hours: 1 }).eq("id", saved["id"]).select())).toHaveLength(0);
    expect(
      rows(await users.ownerB.client.from("job_labor_entries").update({ removal_reason: "x" }).eq("id", saved["id"]).select()),
    ).toHaveLength(0);

    // Nobody deletes a labor entry: it is removed with a reason and stays as a record.
    for (const user of [users.managerA, users.ownerA, users.fieldA, users.ownerB]) {
      expectDenied(await user.client.from("job_labor_entries").delete().eq("id", saved["id"]).select(), "42501");
    }
    expectDenied(await admin.from("job_labor_entries").delete().eq("id", saved["id"]).select(), "42501");
    expectDenied(await admin.from("job_labor_entries").update({ hours: 1, change_reason: "x" }).eq("id", saved["id"]).select(), "42501");
    expectDenied(await asManager.from("job_labor_entries").update({ removal_reason: "  " }).eq("id", february["id"]).select(), "TC110");
    expectDenied(
      await asManager.from("job_labor_entries").update({ removal_reason: "Wrong job", hours: 1 }).eq("id", february["id"]).select(),
      "TC108",
    );
    expectDenied(await asManager.from("job_labor_entries").update({ removed_by: users.ownerA.id }).eq("id", february["id"]).select(), "42501");
    const removed = one(await asManager.from("job_labor_entries").update({ removal_reason: "Wrong job" }).eq("id", february["id"]).select());
    expect(removed).toMatchObject({ removal_reason: "Wrong job", removed_by: users.managerA.id, hours: 2.5, cost_cents: 7500 });
    expect(removed["removed_at"]).not.toBeNull();
    // Removed is final, and the day can be entered again.
    expectDenied(await asManager.from("job_labor_entries").update({ hours: 3, change_reason: "x" }).eq("id", february["id"]).select(), "TC106");
    one(await asManager.from("job_labor_entries").insert(entry({ work_date: "2024-02-05", hours: 3 })).select());

    // The permanent history: original entry, each correction with old and new values, and the removal.
    const labor = async (id: string) =>
      rows(await users.ownerA.client.from("job_labor_entry_events").select("*").eq("entry_id", id).order("created_at"));
    const history = await labor(saved["id"]);
    expect(history.map((event) => event["event_type"])).toEqual(["created", "corrected"]);
    expect(history[0]).toMatchObject({
      actor_id: users.managerA.id, job_id: ids.jobA1, user_id: users.fieldA.id, reason: null,
      details: { values: { work_date: "2024-01-10", hours: 8, hourly_cost_cents: 2500, cost_cents: 20000 } },
    });
    expect(history[1]).toMatchObject({
      actor_id: users.ownerA.id, reason: "Left at noon",
      details: {
        before: { hours: 8, cost_cents: 20000 }, after: { hours: 4, cost_cents: 10000 },
        changes: { hours: { from: 8, to: 4 }, cost_cents: { from: 20000, to: 10000 } },
      },
    });
    expect(history[1]!["created_at"]).not.toBeNull();
    const removal = await labor(february["id"]);
    expect(removal.map((event) => event["event_type"])).toEqual(["created", "removed"]);
    expect(removal[1]).toMatchObject({
      actor_id: users.managerA.id, reason: "Wrong job", details: { values: { hours: 2.5, hourly_cost_cents: 3000, cost_cents: 7500 } },
    });
    // The history itself cannot be written, changed or deleted, by anyone.
    for (const user of [users.managerA, users.ownerA]) {
      const table = user.client.from("job_labor_entry_events");
      expectDenied(await table.update({ reason: "x" }).eq("entry_id", saved["id"]).select(), "42501");
      expectDenied(await table.delete().eq("entry_id", saved["id"]).select(), "42501");
      expectDenied(
        await table.insert({ business_id: ids.businessA, entry_id: saved["id"], job_id: ids.jobA1, user_id: users.fieldA.id, actor_id: user.id, event_type: "created" }).select(),
        "42501",
      );
    }
    expectDenied(await admin.from("job_labor_entry_events").update({ reason: "x" }).eq("entry_id", saved["id"]).select(), "42501");
    expectDenied(await admin.from("job_labor_entry_events").delete().eq("entry_id", saved["id"]).select(), "42501");
    expect(await labor(saved["id"])).toEqual(history);

    // Moving an entry to a date under another rate copies that rate, and says so in the history.
    const moved = one(
      await asManager.from("job_labor_entries").update({ work_date: "2024-02-06", change_reason: "Wrong day" }).eq("id", saved["id"]).select(),
    );
    expect(moved).toMatchObject({ hourly_cost_cents: 3000, cost_cents: 12000 });
    expect((await labor(saved["id"])).at(-1)).toMatchObject({
      details: { changes: { work_date: { from: "2024-01-10", to: "2024-02-06" }, hourly_cost_cents: { from: 2500, to: 3000 } } },
    });

    // Rate corrections: a second rate for the same start date needs a reason, is numbered, keeps
    // the earlier row, applies to new entries only, and never rewrites entries already made.
    expectDenied(
      await asManager.from("labor_rates").insert(rate({ hourly_cost_cents: 3200, effective_from: "2024-02-01" })).select(), "TC111",
    );
    expectDenied(await asManager.from("labor_rates").insert(rate({ revision: 7 })).select(), "42501");
    const correction = one(
      await asManager.from("labor_rates")
        .insert(rate({ hourly_cost_cents: 3200, effective_from: "2024-02-01", correction_reason: "Typed 30 instead of 32" })).select(),
    );
    expect(correction).toMatchObject({ revision: 2, correction_reason: "Typed 30 instead of 32", created_by: users.managerA.id });
    expect(correction["created_at"]).not.toBeNull();
    expect(first).toMatchObject({ revision: 1, correction_reason: null });
    expect(one(await admin.from("job_labor_entries").select("*").eq("id", saved["id"]))).toMatchObject({ hourly_cost_cents: 3000, cost_cents: 12000 });
    const afterCorrection = one(await asManager.from("job_labor_entries").insert(entry({ work_date: "2024-02-07", hours: 1 })).select());
    expect(afterCorrection).toMatchObject({ hourly_cost_cents: 3200, cost_cents: 3200 });
    // A back-dated rate leaves existing entries alone too.
    one(await asManager.from("labor_rates").insert(rate({ hourly_cost_cents: 9900, effective_from: "2024-02-06" })).select());
    expect(one(await admin.from("job_labor_entries").select("*").eq("id", saved["id"]))).toMatchObject({ hourly_cost_cents: 3000, cost_cents: 12000 });

    // Rate history cannot be changed or removed, by anyone.
    for (const user of [users.managerA, users.ownerA]) {
      expectDenied(await user.client.from("labor_rates").update({ hourly_cost_cents: 1 }).eq("id", first["id"]).select(), "42501");
      expectDenied(await user.client.from("labor_rates").delete().eq("id", first["id"]).select(), "42501");
    }
    expectDenied(await admin.from("labor_rates").update({ hourly_cost_cents: 1 }).eq("id", first["id"]).select(), "42501");
    expectDenied(await admin.from("labor_rates").delete().eq("id", first["id"]).select(), "42501");
    expect(rows(await admin.from("labor_rates").select("id").eq("business_id", ids.businessA))).toHaveLength(4);

    // Nothing of this is visible to the employee the rate belongs to.
    expect(rows(await users.fieldA.client.from("labor_rates").select("*"))).toHaveLength(0);
    expect(rows(await users.fieldA.client.from("job_labor_entries").select("*"))).toHaveLength(0);
    expect(rows(await users.fieldA.client.from("job_labor_entry_events").select("*"))).toHaveLength(0);
  });

  it("every other business is exactly as it was", async () => {
    const after = await otherBusinessCounts();
    expect(after).toEqual(othersBefore);
    for (const table of COST_TABLES) expect(after[table]).toBe(0);
  });
});
