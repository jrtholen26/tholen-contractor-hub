// @vitest-environment node
//
// Live tests for submitting expenses the way the app does it: through the server-side helpers
// the server functions call, with database clients built as the server builds them (publishable
// key plus the signed-in person's token). The photo check, the storage step and every database
// rule are real. Two temporary businesses and their accounts are created and removed again.
//
// Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY in the
// environment; without them the whole suite is skipped.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import jpeg from "jpeg-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "@/integrations/supabase/types";
import type { ExpenseFormValues } from "@/lib/data/expenses";
import { loadMyExpenses, loadReceiptLink, resubmitExpense, submitExpense } from "@/lib/data/expenses.server";

import { makeJpeg } from "../helpers/jpeg";

const url = process.env["SUPABASE_URL"];
const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
const serviceKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const configured = Boolean(url && publishableKey && serviceKey);

type Db = SupabaseClient<Database>;
type UserName = "ownerA" | "managerA" | "fieldA" | "fieldA2" | "ownerB" | "fieldB";
interface TestUser { id: string; db: Db }

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const runId = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const BUCKET = "receipts";
const form = (extra: Partial<ExpenseFormValues> = {}): ExpenseFormValues => ({
  amount: "45.99",
  vendor: "Harbor Supply",
  description: "Copper fittings",
  purchaseDate: "2024-03-04",
  category: "materials",
  ...extra,
});

describe.skipIf(!configured)("expenses: submission, receipts and corrections through the server", () => {
  let admin: Db;
  const users = {} as Record<UserName, TestUser>;
  const ids = { businessA: "", businessB: "", jobA1: "", jobA2: "", jobB1: "" };
  const photo = makeJpeg(2000, 1000);

  const expenseRow = async (id: string) => {
    const { data, error } = await admin.from("job_expenses").select("*").eq("id", id).single();
    if (error) throw error;
    return data;
  };
  const expenseCount = async (business: string) =>
    (await admin.from("job_expenses").select("id", { count: "exact", head: true }).eq("business_id", business)).count;
  /** Every file stored under a business, found by walking business/job/expense. */
  const storedFiles = async (business: string) => {
    const files: string[] = [];
    const walk = async (prefix: string, depth: number) => {
      const listed = await admin.storage.from(BUCKET).list(prefix, { limit: 1000 });
      if (listed.error) throw listed.error;
      for (const item of listed.data) {
        const path = `${prefix}/${item.name}`;
        if (depth === 3) files.push(path);
        else await walk(path, depth + 1);
      }
    };
    await walk(business, 1);
    return files;
  };
  const review = async (
    reviewer: TestUser,
    id: string,
    change: { status: "approved" | "rejected" | "voided"; rejection_reason?: string; void_reason?: string },
  ) => {
    const result = await reviewer.db.from("job_expenses").update(change).eq("id", id).select("id");
    expect(result.error).toBeNull();
    expect(result.data).toHaveLength(1);
  };
  const submitted = async (user: TestUser, job: string, values = form()) => {
    const result = await submitExpense(user.db, user.id, ids.businessA, job, values, photo);
    if (!result.ok) throw new Error(result.message);
    return result.id;
  };

  beforeAll(async () => {
    admin = createClient<Database>(url!, serviceKey!, options);
    for (const name of ["ownerA", "managerA", "fieldA", "fieldA2", "ownerB", "fieldB"] as const) {
      const email = `hub-exp-${runId}-${name.toLowerCase()}@example.com`;
      const password = `Pw-${runId}-${Math.random().toString(36).slice(2)}!`;
      const created = await admin.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { full_name: `Test ${name}` },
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
    for (const [key, owner, label] of [["businessA", users.ownerA, "A"], ["businessB", users.ownerB, "B"]] as const) {
      const registered = await owner.db.rpc("register_business", { _name: `Expenses ${label} ${runId}` });
      if (registered.error) throw registered.error;
      ids[key] = registered.data;
    }
    const team = await admin.from("memberships").insert([
      { business_id: ids.businessA, user_id: users.managerA.id, role: "office_manager", status: "active" },
      { business_id: ids.businessA, user_id: users.fieldA.id, role: "field_employee", status: "active" },
      { business_id: ids.businessA, user_id: users.fieldA2.id, role: "field_employee", status: "active" },
      { business_id: ids.businessB, user_id: users.fieldB.id, role: "field_employee", status: "active" },
    ]);
    if (team.error) throw team.error;
    const job = async (owner: TestUser, business: string, title: string, assignee: TestUser) => {
      const customer = await owner.db.from("customers").insert({ business_id: business, name: `${title} customer` }).select("id").single();
      if (customer.error) throw customer.error;
      const created = await owner.db
        .from("jobs").insert({ business_id: business, customer_id: customer.data.id, title, job_number: 0 }).select("id").single();
      if (created.error) throw created.error;
      const assigned = await owner.db.from("job_assignments").insert({ business_id: business, job_id: created.data.id, user_id: assignee.id });
      if (assigned.error) throw assigned.error;
      return created.data.id;
    };
    ids.jobA1 = await job(users.ownerA, ids.businessA, "Job A1", users.fieldA);
    ids.jobA2 = await job(users.ownerA, ids.businessA, "Job A2", users.fieldA2);
    ids.jobB1 = await job(users.ownerB, ids.businessB, "Job B1", users.fieldB);
  }, 180_000);

  afterAll(async () => {
    if (!admin) return;
    const businessIds = [ids.businessA, ids.businessB].filter(Boolean);
    for (const business of businessIds) {
      const files = await storedFiles(business);
      for (let index = 0; index < files.length; index += 50) {
        await admin.storage.from(BUCKET).remove(files.slice(index, index + 50));
      }
      expect(await storedFiles(business)).toHaveLength(0);
    }
    if (businessIds.length > 0) {
      expect((await admin.from("businesses").delete().in("id", businessIds)).error).toBeNull();
    }
    for (const user of Object.values(users)) {
      expect((await admin.auth.admin.deleteUser(user.id)).error).toBeNull();
    }
  }, 180_000);

  it("field employee: an expense with a photo on an assigned job is stored, re-encoded and waits for review", async () => {
    const result = await submitExpense(users.fieldA.db, users.fieldA.id, ids.businessA, ids.jobA1, form({ amount: "$1,245.50", category: "other" }), photo);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const row = await expenseRow(result.id);
    expect(row).toMatchObject({
      business_id: ids.businessA, job_id: ids.jobA1, submitted_by: users.fieldA.id, status: "submitted",
      amount_cents: 124550, vendor: "Harbor Supply", description: "Copper fittings", purchase_date: "2024-03-04",
      category: "other", manager_submitted: false, reviewed_by: null,
    });
    expect(row.receipt_path).toMatch(new RegExp(`^${ids.businessA}/${ids.jobA1}/${result.id}/[0-9a-f-]{36}\\.jpg$`));

    // What is stored is a fresh JPEG, 1600 px on its longest edge, not the bytes that were sent.
    const file = await admin.storage.from(BUCKET).download(row.receipt_path!);
    expect(file.error).toBeNull();
    const stored = new Uint8Array(await file.data!.arrayBuffer());
    expect(file.data!.type).toBe("image/jpeg");
    expect(stored.byteLength).toBeLessThan(photo.byteLength);
    const decoded = jpeg.decode(stored, { useTArray: true });
    expect([decoded.width, decoded.height]).toEqual([1600, 800]);
  });

  it("field employee: no photo, an unassigned job or another business is refused and nothing is stored", async () => {
    const before = { rows: await expenseCount(ids.businessA), files: (await storedFiles(ids.businessA)).length };
    const field = users.fieldA;

    expect(await submitExpense(field.db, field.id, ids.businessA, ids.jobA1, form(), null)).toEqual({
      ok: false, message: "Add a photo of the receipt first.", field: "photo",
    });
    // An explanation never replaces the photo for a field employee.
    expect(await submitExpense(field.db, field.id, ids.businessA, ids.jobA1, form(), null, "Lost it")).toMatchObject({ ok: false, field: "photo" });
    // Job A2 is assigned to a colleague.
    expect(await submitExpense(field.db, field.id, ids.businessA, ids.jobA2, form(), photo)).toMatchObject({
      ok: false, message: "You can only add expenses to jobs that are assigned to you.",
    });
    // A job of another business filed under this one, and another business outright.
    expect((await submitExpense(field.db, field.id, ids.businessA, ids.jobB1, form(), photo)).ok).toBe(false);
    await expect(submitExpense(field.db, field.id, ids.businessB, ids.jobB1, form(), photo)).rejects.toThrow(/Forbidden/);
    await expect(submitExpense(users.ownerB.db, users.ownerB.id, ids.businessA, ids.jobA1, form(), photo)).rejects.toThrow(/Forbidden/);
    // Details the form would have caught are refused by the server too.
    for (const bad of [{ amount: "0" }, { amount: "abc" }, { vendor: "  " }, { description: "" }, { purchaseDate: "2999-01-01" }]) {
      expect((await submitExpense(field.db, field.id, ids.businessA, ids.jobA1, form(bad), photo)).ok).toBe(false);
    }

    expect(await expenseCount(ids.businessA)).toBe(before.rows);
    expect(await expenseCount(ids.businessB)).toBe(0);
    expect((await storedFiles(ids.businessA)).length).toBe(before.files);
    expect(await storedFiles(ids.businessB)).toHaveLength(0);
  });

  it("missing, invalid and damaged receipt files are refused with a clear message", async () => {
    const before = { rows: await expenseCount(ids.businessA), files: (await storedFiles(ids.businessA)).length };
    const good = makeJpeg(300, 300);
    const text = new TextEncoder();
    const oversized = new Uint8Array(5 * 1024 * 1024 + 10);
    oversized.set([0xff, 0xd8, 0xff], 0);
    const cases: [string, Uint8Array, RegExp][] = [
      ["empty file", new Uint8Array(), /empty/],
      ["text renamed to .jpg", text.encode("this is not a photo"), /isn't a photo/],
      ["PNG", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]), /isn't a photo/],
      ["PDF", text.encode("%PDF-1.7 fake"), /isn't a photo/],
      ["script in JPEG markers", new Uint8Array([0xff, 0xd8, 0xff, ...text.encode("<script>x</script>"), 0xff, 0xd9]), /damaged/],
      ["cut-off JPEG", good.slice(0, good.length / 2), /damaged/],
      ["over 5 MB", oversized, /larger than 5 MB/],
    ];
    for (const [label, bytes, message] of cases) {
      const result = await submitExpense(users.fieldA.db, users.fieldA.id, ids.businessA, ids.jobA1, form(), bytes);
      expect(result, label).toMatchObject({ ok: false, field: "photo" });
      if (!result.ok) expect(result.message, label).toMatch(message);
    }
    // The same check protects managers.
    expect((await submitExpense(users.ownerA.db, users.ownerA.id, ids.businessA, ids.jobA1, form(), text.encode("nope"))).ok).toBe(false);
    expect(await expenseCount(ids.businessA)).toBe(before.rows);
    expect((await storedFiles(ids.businessA)).length).toBe(before.files);
  });

  it("owners and office managers: approved on saving; no receipt only with an explanation", async () => {
    for (const manager of [users.ownerA, users.managerA]) {
      const withPhoto = await submitExpense(manager.db, manager.id, ids.businessA, ids.jobA2, form(), photo);
      expect(withPhoto.ok).toBe(true);
      if (withPhoto.ok) {
        expect(await expenseRow(withPhoto.id)).toMatchObject({
          status: "approved", manager_submitted: true, submitted_by: manager.id, reviewed_by: manager.id, no_receipt_reason: null,
        });
      }
      expect(await submitExpense(manager.db, manager.id, ids.businessA, ids.jobA2, form(), null)).toEqual({
        ok: false, message: "Explain why there is no receipt.",
      });
      expect((await submitExpense(manager.db, manager.id, ids.businessA, ids.jobA2, form(), null, "   ")).ok).toBe(false);
      const without = await submitExpense(manager.db, manager.id, ids.businessA, ids.jobA2, form(), null, " Paid cash, no receipt given ");
      expect(without.ok).toBe(true);
      if (without.ok) {
        expect(await expenseRow(without.id)).toMatchObject({
          status: "approved", receipt_path: null, no_receipt_reason: "Paid cash, no receipt given",
        });
      }
    }
  });

  it("My Expenses and receipts: each person sees only their own; other employees and businesses see nothing", async () => {
    const id = await submitted(users.fieldA, ids.jobA1);
    const path = (await expenseRow(id)).receipt_path!;

    const mine = await loadMyExpenses(users.fieldA.db, users.fieldA.id, ids.businessA);
    expect(mine.expenses.length).toBeGreaterThan(0);
    const listed = mine.expenses.find((expense) => expense.id === id);
    expect(listed).toMatchObject({
      jobId: ids.jobA1, jobTitle: "Job A1", vendor: "Harbor Supply", amountCents: 4599, purchaseDate: "2024-03-04",
      category: "materials", status: "submitted", rejectionReason: "", hasReceipt: true,
    });
    expect(listed?.jobNumber).toMatch(/^J-\d+$/);
    const allMine = await admin.from("job_expenses").select("id").eq("business_id", ids.businessA).eq("submitted_by", users.fieldA.id);
    expect(mine.expenses.map((expense) => expense.id).sort()).toEqual((allMine.data ?? []).map((row) => row.id).sort());
    // A colleague, and the managers' own lists, never include it.
    expect((await loadMyExpenses(users.fieldA2.db, users.fieldA2.id, ids.businessA)).expenses).toHaveLength(0);
    expect((await loadMyExpenses(users.ownerA.db, users.ownerA.id, ids.businessA)).expenses.some((expense) => expense.id === id)).toBe(false);
    await expect(loadMyExpenses(users.ownerB.db, users.ownerB.id, ids.businessA)).rejects.toThrow(/Forbidden/);
    await expect(loadMyExpenses(users.fieldA.db, users.fieldA.id, ids.businessB)).rejects.toThrow(/Forbidden/);

    // The receipt: a one-minute link for its submitter and the business's managers only.
    for (const viewer of [users.fieldA, users.managerA, users.ownerA]) {
      const link = await loadReceiptLink(viewer.db, viewer.id, ids.businessA, id);
      expect(link.ok).toBe(true);
      if (link.ok) {
        const response = await fetch(link.url);
        expect(response.status).toBe(200);
        expect(response.headers.get("content-type")).toBe("image/jpeg");
        expect(new URL(link.url).pathname).toContain("/object/sign/");
      }
    }
    expect(await loadReceiptLink(users.fieldA2.db, users.fieldA2.id, ids.businessA, id)).toMatchObject({ ok: false });
    await expect(loadReceiptLink(users.ownerB.db, users.ownerB.id, ids.businessA, id)).rejects.toThrow(/Forbidden/);
    expect(await loadReceiptLink(users.ownerB.db, users.ownerB.id, ids.businessB, id)).toMatchObject({ ok: false });
    expect(await loadReceiptLink(users.fieldB.db, users.fieldB.id, ids.businessB, id)).toMatchObject({ ok: false });

    // Straight at storage: no public address, and strangers can neither read, list, replace nor upload.
    expect((await fetch(`${url}/storage/v1/object/public/${BUCKET}/${path}`)).ok).toBe(false);
    for (const stranger of [users.fieldA2, users.ownerB, users.fieldB]) {
      const bucket = stranger.db.storage.from(BUCKET);
      expect((await bucket.download(path)).error).not.toBeNull();
      expect((await bucket.createSignedUrl(path, 60)).error).not.toBeNull();
      expect((await bucket.list(path.split("/").slice(0, 3).join("/"))).data ?? []).toHaveLength(0);
      expect((await bucket.remove([path])).data ?? []).toHaveLength(0);
    }
    for (const anyone of [users.fieldA, users.managerA, users.ownerA, users.ownerB]) {
      const bucket = anyone.db.storage.from(BUCKET);
      const fresh = `${ids.businessA}/${ids.jobA1}/${crypto.randomUUID()}/${crypto.randomUUID()}.jpg`;
      expect((await bucket.upload(fresh, photo, { contentType: "image/jpeg" })).error).not.toBeNull();
      expect((await bucket.upload(path, photo, { contentType: "image/jpeg", upsert: true })).error).not.toBeNull();
      expect((await bucket.remove([path])).data ?? []).toHaveLength(0);
    }
    expect((await users.fieldA.db.storage.from(BUCKET).download(path)).error).toBeNull();
  }, 60_000);

  it("a rejected expense is corrected and resubmitted by its submitter only, with or without a new photo", async () => {
    const id = await submitted(users.fieldA, ids.jobA1);
    const firstPath = (await expenseRow(id)).receipt_path!;
    const field = users.fieldA;

    // While it waits for review it is not open for changes through the app.
    expect(await resubmitExpense(field.db, field.id, ids.businessA, id, form({ amount: "50" }), null)).toEqual({
      ok: false, message: "This expense is already waiting for review.",
    });
    await review(users.managerA, id, { status: "rejected", rejection_reason: "Amount doesn't match the receipt" });
    const rejected = (await loadMyExpenses(field.db, field.id, ids.businessA)).expenses.find((expense) => expense.id === id);
    expect(rejected).toMatchObject({ status: "rejected", rejectionReason: "Amount doesn't match the receipt" });

    // Not a colleague, a manager or another business.
    for (const other of [users.fieldA2, users.managerA, users.ownerA]) {
      expect((await resubmitExpense(other.db, other.id, ids.businessA, id, form(), null)).ok).toBe(false);
    }
    await expect(resubmitExpense(users.ownerB.db, users.ownerB.id, ids.businessA, id, form(), null)).rejects.toThrow(/Forbidden/);
    expect((await resubmitExpense(users.ownerB.db, users.ownerB.id, ids.businessB, id, form(), null)).ok).toBe(false);
    // A bad photo or bad details leave it rejected and untouched.
    expect((await resubmitExpense(field.db, field.id, ids.businessA, id, form(), new TextEncoder().encode("nope"))).ok).toBe(false);
    expect((await resubmitExpense(field.db, field.id, ids.businessA, id, form({ amount: "" }), null)).ok).toBe(false);
    expect(await expenseRow(id)).toMatchObject({ status: "rejected", amount_cents: 4599, receipt_path: firstPath });

    // Corrected amount, same photo.
    expect(await resubmitExpense(field.db, field.id, ids.businessA, id, form({ amount: "54.10", vendor: "Mill Hardware" }), null)).toEqual({ ok: true, id });
    expect(await expenseRow(id)).toMatchObject({
      status: "submitted", amount_cents: 5410, vendor: "Mill Hardware", rejection_reason: null, reviewed_by: null, receipt_path: firstPath,
    });

    // Rejected again, corrected with a new photo: the new one is attached, the first is still on file.
    await review(users.ownerA, id, { status: "rejected", rejection_reason: "Photo is unreadable" });
    expect((await resubmitExpense(field.db, field.id, ids.businessA, id, form({ amount: "54.10" }), makeJpeg(640, 480))).ok).toBe(true);
    const after = await expenseRow(id);
    expect(after.status).toBe("submitted");
    expect(after.receipt_path).not.toBe(firstPath);
    expect(after.receipt_path).toMatch(new RegExp(`^${ids.businessA}/${ids.jobA1}/${id}/`));
    expect((await admin.storage.from(BUCKET).download(firstPath)).error).toBeNull();

    const history = await admin.from("job_expense_events").select("event_type, actor_id").eq("expense_id", id).order("created_at");
    expect((history.data ?? []).map((event) => event.event_type)).toEqual(["submitted", "rejected", "resubmitted", "rejected", "resubmitted"]);

    // Once the job is no longer assigned to them, they can no longer resubmit.
    await review(users.ownerA, id, { status: "rejected", rejection_reason: "Wrong job" });
    const unassign = await admin.from("job_assignments").delete().eq("job_id", ids.jobA1).eq("user_id", field.id);
    expect(unassign.error).toBeNull();
    try {
      expect((await resubmitExpense(field.db, field.id, ids.businessA, id, form(), null)).ok).toBe(false);
      expect((await resubmitExpense(field.db, field.id, ids.businessA, id, form(), makeJpeg(64, 64))).ok).toBe(false);
      expect((await expenseRow(id)).status).toBe("rejected");
    } finally {
      const again = await users.ownerA.db.from("job_assignments").insert({ business_id: ids.businessA, job_id: ids.jobA1, user_id: field.id });
      expect(again.error).toBeNull();
    }
  }, 60_000);

  it("approved and voided expenses cannot be changed by the employee, through the app or straight at the database", async () => {
    const id = await submitted(users.fieldA, ids.jobA1);
    const field = users.fieldA;
    await review(users.managerA, id, { status: "approved" });
    const approved = await expenseRow(id);

    for (const attempt of [null, makeJpeg(64, 64)]) {
      expect(await resubmitExpense(field.db, field.id, ids.businessA, id, form({ amount: "1" }), attempt)).toEqual({
        ok: false, message: "This expense is approved and can no longer be changed.",
      });
    }
    const direct = await field.db.from("job_expenses").update({ amount_cents: 1 }).eq("id", id).select("id");
    expect(direct.data ?? []).toHaveLength(0);
    expect(await expenseRow(id)).toEqual(approved);
    expect((await loadMyExpenses(field.db, field.id, ids.businessA)).expenses.find((expense) => expense.id === id)?.status).toBe("approved");

    await review(users.ownerA, id, { status: "voided", void_reason: "Entered twice" });
    const voided = await expenseRow(id);
    expect(await resubmitExpense(field.db, field.id, ids.businessA, id, form({ amount: "1" }), null)).toEqual({
      ok: false, message: "This expense is voided and can no longer be changed.",
    });
    expect((await field.db.from("job_expenses").update({ amount_cents: 1 }).eq("id", id).select("id")).data ?? []).toHaveLength(0);
    expect(await expenseRow(id)).toEqual(voided);
    expect((await loadMyExpenses(field.db, field.id, ids.businessA)).expenses.find((expense) => expense.id === id)?.status).toBe("voided");
    // The receipt of an approved or voided expense stays where it is.
    expect((await admin.storage.from(BUCKET).download(voided.receipt_path!)).error).toBeNull();
  });
});
