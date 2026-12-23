// Server-only expense access. Everything is read and written with the signed-in person's own
// database client, so the database rules decide what they may see and change. The single
// exception is storing a receipt photo: nobody can upload to the receipts storage directly,
// so after this module has (1) checked the bytes are a real photo and re-encoded them and
// (2) asked the database, as the caller, whether they may attach a receipt to that job, it
// stores the file with the server's administrative key and marks it with the person's ID.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

import { isDemoBusiness, requireActiveMembership } from "./business.server";
import {
  MAX_RECEIPT_BYTES,
  canFixExpense,
  expenseSchema,
  receiptProblemMessages,
  type ExpenseFormValues,
  type ExpenseWriteResult,
  type MyExpensesResult,
  type ReceiptLinkResult,
} from "./expenses";
import { processReceiptImage } from "./receipt-image.server";

type Db = SupabaseClient<Database>;

const BUCKET = "receipts";
const LINK_SECONDS = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const DEMO_READ_ONLY = "Demonstration records are fictional, so expenses can't be added here.";
const RECEIPT_REQUIRED = "Add a photo of the receipt first.";
const REASON_REQUIRED = "Explain why there is no receipt.";
const NOT_ASSIGNED = "You can only add expenses to jobs that are assigned to you.";
const JOB_GONE = "That job no longer exists, or you no longer have access to it.";
const EXPENSE_GONE = "That expense no longer exists, or it isn't yours.";
const PHOTO_NOT_SAVED = "We couldn't save the receipt photo. Please try again.";
const NOT_SAVED = "We couldn't save the expense. Please try again.";

const fail = (message: string, field?: "photo"): ExpenseWriteResult =>
  field ? { ok: false, message, field } : { ok: false, message };

/** Tomorrow in UTC: the server cannot know the person's time zone, and the database allows the same. */
function latestPurchaseDate(): string {
  return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function writeProblem(error: { code?: string; message: string }): string {
  switch (error.code) {
    case "TC101":
      return RECEIPT_REQUIRED;
    case "TC102":
      return "We couldn't find the receipt photo for this expense. Please add it again.";
    case "TC103":
      return REASON_REQUIRED;
    case "TC106":
      return "This expense can no longer be changed.";
    case "TC107":
      return "The purchase date can't be in the future.";
    case "42501":
      return NOT_ASSIGNED;
    case "23503":
      return JOB_GONE;
    case "23514":
      return "Check the amount, vendor and date, then try again.";
    default:
      console.error(`[data] expense: ${error.message}`);
      return NOT_SAVED;
  }
}

/** Checks the photo, asks the database whether the caller may attach it, then stores it. */
async function storeReceipt(
  db: Db,
  userId: string,
  businessId: string,
  jobId: string,
  expenseId: string,
  photo: Uint8Array,
): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  if (photo.byteLength > MAX_RECEIPT_BYTES) return { ok: false, message: receiptProblemMessages.too_large };
  const processed = processReceiptImage(photo);
  if (!processed.ok) return { ok: false, message: receiptProblemMessages[processed.problem] };

  const allowed = await db.rpc("can_upload_receipt", {
    _business_id: businessId,
    _job_id: jobId,
    _expense_id: expenseId,
  });
  if (allowed.error) {
    console.error(`[data] receipt check: ${allowed.error.message}`);
    return { ok: false, message: PHOTO_NOT_SAVED };
  }
  if (!allowed.data) return { ok: false, message: NOT_ASSIGNED };

  const path = `${businessId}/${jobId}/${expenseId}/${crypto.randomUUID()}.jpg`;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const stored = await supabaseAdmin.storage.from(BUCKET).upload(path, processed.jpeg, {
    contentType: "image/jpeg",
    upsert: false,
    metadata: { uploaded_by: userId },
  });
  if (stored.error) {
    console.error(`[data] receipt storage: ${stored.error.message}`);
    return { ok: false, message: PHOTO_NOT_SAVED };
  }
  return { ok: true, path };
}

/** Removes a photo that was stored for an expense which then could not be saved. */
async function discardReceipt(path: string): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.storage.from(BUCKET).remove([path]);
  } catch (problem) {
    console.error("[data] receipt cleanup failed", problem instanceof Error ? problem.message : problem);
  }
}

export async function loadMyExpenses(db: Db, userId: string, businessId: string): Promise<MyExpensesResult> {
  await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return { isDemo: true, expenses: [] };
  const { data, error } = await db
    .from("job_expenses")
    .select(
      "id, job_id, vendor, description, purchase_date, amount_cents, category, status, rejection_reason, receipt_path, created_at, jobs!job_expenses_job_same_business_fkey(job_number, title)",
    )
    .eq("business_id", businessId)
    .eq("submitted_by", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error(`[data] my expenses: ${error.message}`);
    throw new Error("Could not load your expenses.");
  }
  return {
    isDemo: false,
    expenses: data.map((row) => ({
      id: row.id,
      jobId: row.job_id,
      jobNumber: row.jobs ? `J-${row.jobs.job_number}` : "",
      jobTitle: row.jobs?.title ?? "",
      vendor: row.vendor,
      description: row.description ?? "",
      purchaseDate: row.purchase_date,
      amountCents: row.amount_cents,
      category: row.category,
      status: row.status,
      rejectionReason: row.rejection_reason ?? "",
      hasReceipt: row.receipt_path !== null,
      submittedAt: row.created_at,
    })),
  };
}

/**
 * Records an expense on a job. Field employees must send a receipt photo and their expense
 * waits for review; owners and office managers may send none, with an explanation, and theirs
 * is approved on saving. The database enforces all of that again.
 */
export async function submitExpense(
  db: Db,
  userId: string,
  businessId: string,
  jobId: string,
  values: ExpenseFormValues,
  photo: Uint8Array | null,
  noReceiptReason = "",
): Promise<ExpenseWriteResult> {
  const role = await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return fail(DEMO_READ_ONLY);
  if (!UUID.test(businessId) || !UUID.test(jobId)) return fail(JOB_GONE);
  const parsed = expenseSchema(latestPurchaseDate()).safeParse(values);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? NOT_SAVED);
  const reason = noReceiptReason.trim();
  if (!photo) {
    if (role === "field_employee") return fail(RECEIPT_REQUIRED, "photo");
    if (reason === "") return fail(REASON_REQUIRED);
  }

  const expenseId = crypto.randomUUID();
  let path: string | null = null;
  if (photo) {
    const stored = await storeReceipt(db, userId, businessId, jobId, expenseId, photo);
    if (!stored.ok) return fail(stored.message, "photo");
    path = stored.path;
  }

  const { error } = await db.from("job_expenses").insert({
    id: expenseId,
    business_id: businessId,
    job_id: jobId,
    category: parsed.data.category,
    vendor: parsed.data.vendor,
    purchase_date: parsed.data.purchaseDate,
    description: parsed.data.description,
    amount_cents: parsed.data.amount,
    receipt_path: path,
    ...(path === null ? { no_receipt_reason: reason.slice(0, 1000) } : {}),
  });
  if (error) {
    if (path) await discardReceipt(path);
    return fail(writeProblem(error));
  }
  return { ok: true, id: expenseId };
}

/** A person corrects their own rejected expense, optionally with a new photo; it goes back for review. */
export async function resubmitExpense(
  db: Db,
  userId: string,
  businessId: string,
  expenseId: string,
  values: ExpenseFormValues,
  photo: Uint8Array | null,
): Promise<ExpenseWriteResult> {
  await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return fail(DEMO_READ_ONLY);
  if (!UUID.test(businessId) || !UUID.test(expenseId)) return fail(EXPENSE_GONE);
  const parsed = expenseSchema(latestPurchaseDate()).safeParse(values);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? NOT_SAVED);

  const current = await db
    .from("job_expenses")
    .select("id, job_id, status, submitted_by")
    .eq("business_id", businessId)
    .eq("id", expenseId)
    .maybeSingle();
  if (current.error) return fail(writeProblem(current.error));
  if (!current.data || current.data.submitted_by !== userId) return fail(EXPENSE_GONE);
  if (!canFixExpense(current.data.status)) {
    return fail(
      current.data.status === "submitted"
        ? "This expense is already waiting for review."
        : `This expense is ${current.data.status} and can no longer be changed.`,
    );
  }

  let path: string | null = null;
  if (photo) {
    const stored = await storeReceipt(db, userId, businessId, current.data.job_id, expenseId, photo);
    if (!stored.ok) return fail(stored.message, "photo");
    path = stored.path;
  }

  const updated = await db
    .from("job_expenses")
    .update({
      category: parsed.data.category,
      vendor: parsed.data.vendor,
      purchase_date: parsed.data.purchaseDate,
      description: parsed.data.description,
      amount_cents: parsed.data.amount,
      ...(path ? { receipt_path: path } : {}),
    })
    .eq("business_id", businessId)
    .eq("id", expenseId)
    .select("id");
  if (updated.error || updated.data.length === 0) {
    if (path) await discardReceipt(path);
    return fail(updated.error ? writeProblem(updated.error) : NOT_ASSIGNED);
  }
  return { ok: true, id: expenseId };
}

/** A link to one receipt that works for about a minute, only for someone allowed to see it. */
export async function loadReceiptLink(
  db: Db,
  userId: string,
  businessId: string,
  expenseId: string,
): Promise<ReceiptLinkResult> {
  await requireActiveMembership(db, userId, businessId);
  const unavailable: ReceiptLinkResult = { ok: false, message: "The receipt photo isn't available." };
  if (!UUID.test(expenseId)) return unavailable;
  const { data, error } = await db
    .from("job_expenses")
    .select("receipt_path")
    .eq("business_id", businessId)
    .eq("id", expenseId)
    .maybeSingle();
  if (error || !data?.receipt_path) return unavailable;
  const link = await db.storage.from(BUCKET).createSignedUrl(data.receipt_path, LINK_SECONDS);
  if (link.error || !link.data?.signedUrl) return unavailable;
  return { ok: true, url: link.data.signedUrl };
}
