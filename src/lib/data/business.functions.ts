// Server functions for the signed-in person. requireSupabaseAuth verifies the bearer token
// that attachSupabaseAuth (src/start.ts) sends, and hands each handler a database client
// that acts as that person, so row level security applies to everything below.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { onboardingSchema } from "@/lib/auth/schemas";

import {
  addJobNote,
  deleteCustomer,
  loadAccessContext,
  loadCustomer,
  loadCustomers,
  loadDashboard,
  loadJob,
  loadJobOptions,
  loadJobs,
  loadSchedule,
  loadWorkspace,
  registerBusinessOnce,
  saveCustomer,
  saveJob,
  setCustomerActive,
  setJobAssignments,
  setJobStatus,
} from "./business.server";
import { customerSchema } from "./customers";
import { EXPENSE_CATEGORIES } from "./expenses";
import { loadMyExpenses, loadReceiptLink, resubmitExpense, submitExpense } from "./expenses.server";
import { JOB_STATUSES, jobSchema, noteSchema } from "./jobs";
import { requestBaseUrl } from "./invitation-email.server";
import { accountSchema, businessProfileSchema } from "./settings";
import { loadSettings, saveAccount, saveBusinessProfile } from "./settings.server";
import { inviteSchema, invitationTokenSchema, ROLES } from "./team";
import {
  acceptInvitation,
  cancelInvitation,
  createInvitation,
  loadTeam,
  loadTeamMember,
  previewInvitation,
  renewInvitation,
  updateMember,
} from "./team.server";

const businessInput = z.object({ businessId: z.string().uuid() });

export const fetchAccessContext = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => loadAccessContext(context.supabase, context.userId));

export const submitOnboarding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => onboardingSchema.parse(data))
  .handler(async ({ context, data }) => registerBusinessOnce(context.supabase, context.userId, data));

export const fetchWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadWorkspace(context.supabase, context.userId, data.businessId));

export const fetchJobs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadJobs(context.supabase, context.userId, data.businessId));

export const fetchCustomers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadCustomers(context.supabase, context.userId, data.businessId));

export const fetchTeam = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadTeam(context.supabase, context.userId, data.businessId));

const memberInput = businessInput.extend({ memberId: z.string().uuid() });
const invitationInput = businessInput.extend({ invitationId: z.string().uuid() });
const tokenInput = z.object({ token: invitationTokenSchema });

export const fetchTeamMember = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.extend({ memberId: z.string().max(100) }).parse(data))
  .handler(async ({ context, data }) =>
    loadTeamMember(context.supabase, context.userId, data.businessId, data.memberId),
  );

export const submitMemberRole = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => memberInput.extend({ role: z.enum(ROLES) }).parse(data))
  .handler(async ({ context, data }) =>
    updateMember(context.supabase, context.userId, data.businessId, data.memberId, { role: data.role }),
  );

export const submitMemberStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => memberInput.extend({ active: z.boolean() }).parse(data))
  .handler(async ({ context, data }) =>
    updateMember(context.supabase, context.userId, data.businessId, data.memberId, {
      status: data.active ? "active" : "inactive",
    }),
  );

export const submitInvitation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.extend({ invitation: inviteSchema }).parse(data))
  .handler(async ({ context, data }) =>
    createInvitation(context.supabase, context.userId, data.businessId, data.invitation, await requestBaseUrl()),
  );

export const submitInvitationRenewal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => invitationInput.parse(data))
  .handler(async ({ context, data }) =>
    renewInvitation(context.supabase, context.userId, data.businessId, data.invitationId, await requestBaseUrl()),
  );

export const submitInvitationCancellation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => invitationInput.parse(data))
  .handler(async ({ context, data }) =>
    cancelInvitation(context.supabase, context.userId, data.businessId, data.invitationId),
  );

// The two below take no business ID: the invitation itself names the business, and the
// database only answers for the signed-in person's own confirmed email address.
export const fetchInvitationPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => tokenInput.parse(data))
  .handler(async ({ context, data }) => previewInvitation(context.supabase, data.token));

export const submitInvitationAcceptance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => tokenInput.parse(data))
  .handler(async ({ context, data }) => acceptInvitation(context.supabase, data.token));

export const fetchDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadDashboard(context.supabase, context.userId, data.businessId));

const customerRef = businessInput.extend({ customerId: z.string().min(1).max(64) });
const storedCustomerRef = businessInput.extend({ customerId: z.string().uuid() });

export const fetchCustomer = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => customerRef.parse(data))
  .handler(async ({ context, data }) =>
    loadCustomer(context.supabase, context.userId, data.businessId, data.customerId),
  );

export const submitCustomer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    businessInput.extend({ customerId: z.string().uuid().optional(), values: customerSchema }).parse(data),
  )
  .handler(async ({ context, data }) =>
    saveCustomer(context.supabase, context.userId, data.businessId, data.values, data.customerId),
  );

export const submitCustomerStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => storedCustomerRef.extend({ active: z.boolean() }).parse(data))
  .handler(async ({ context, data }) =>
    setCustomerActive(context.supabase, context.userId, data.businessId, data.customerId, data.active),
  );

export const submitCustomerRemoval = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => storedCustomerRef.parse(data))
  .handler(async ({ context, data }) =>
    deleteCustomer(context.supabase, context.userId, data.businessId, data.customerId),
  );

const storedJobRef = businessInput.extend({ jobId: z.string().uuid() });

export const fetchJob = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.extend({ jobId: z.string().min(1).max(64) }).parse(data))
  .handler(async ({ context, data }) => loadJob(context.supabase, context.userId, data.businessId, data.jobId));

export const fetchJobOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadJobOptions(context.supabase, context.userId, data.businessId));

export const submitJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    businessInput.extend({ jobId: z.string().uuid().optional(), values: jobSchema }).parse(data),
  )
  .handler(async ({ context, data }) =>
    saveJob(context.supabase, context.userId, data.businessId, data.values, data.jobId),
  );

export const submitJobStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => storedJobRef.extend({ status: z.enum(JOB_STATUSES) }).parse(data))
  .handler(async ({ context, data }) =>
    setJobStatus(context.supabase, context.userId, data.businessId, data.jobId, data.status),
  );

export const submitJobNote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => storedJobRef.extend({ body: noteSchema }).parse(data))
  .handler(async ({ context, data }) =>
    addJobNote(context.supabase, context.userId, data.businessId, data.jobId, data.body),
  );

export const submitJobAssignments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    storedJobRef.extend({ assigneeIds: z.array(z.string().uuid()).max(100) }).parse(data),
  )
  .handler(async ({ context, data }) =>
    setJobAssignments(context.supabase, context.userId, data.businessId, data.jobId, data.assigneeIds),
  );

const instant = z.string().max(40).refine((value) => !Number.isNaN(Date.parse(value)), { message: "Invalid date." });
const MAX_SPAN = 62 * 24 * 60 * 60 * 1000;

export const fetchSchedule = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    businessInput
      .extend({ from: instant, to: instant })
      .refine((range) => {
        const span = Date.parse(range.to) - Date.parse(range.from);
        return span > 0 && span <= MAX_SPAN;
      }, "Invalid date range.")
      .parse(data),
  )
  .handler(async ({ context, data }) =>
    loadSchedule(
      context.supabase,
      context.userId,
      data.businessId,
      new Date(data.from).toISOString(),
      new Date(data.to).toISOString(),
    ),
  );

export const fetchSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadSettings(context.supabase, context.userId, data.businessId));

export const submitBusinessProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.extend({ values: businessProfileSchema }).parse(data))
  .handler(async ({ context, data }) =>
    saveBusinessProfile(context.supabase, context.userId, data.businessId, data.values),
  );

/** Takes no person ID: it only ever changes the signed-in person's own details. */
export const submitAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ values: accountSchema }).parse(data))
  .handler(async ({ context, data }) => saveAccount(context.supabase, context.userId, data.values));

// Expenses. The form arrives as form data because it carries the receipt photo; the fields are
// only bounded here and are validated properly, with friendly messages, in expenses.server.ts.
const expenseFields = z.object({
  businessId: z.string().uuid().toLowerCase(),
  amount: z.string().max(40),
  vendor: z.string().max(400),
  description: z.string().max(4000),
  purchaseDate: z.string().max(20),
  category: z.enum(EXPENSE_CATEGORIES),
});

function readExpenseForm<T extends z.ZodRawShape>(data: unknown, extra: T) {
  if (!(data instanceof FormData)) throw new Error("Expected an expense form.");
  const text = (key: string) => {
    const value = data.get(key);
    return typeof value === "string" ? value : "";
  };
  const keys = [...Object.keys(expenseFields.shape), ...Object.keys(extra)];
  const fields = expenseFields.extend(extra).parse(Object.fromEntries(keys.map((key) => [key, text(key)])));
  const photo = data.get("photo");
  return { fields, photo: photo instanceof File && photo.size > 0 ? photo : null };
}

/** The photo's bytes, or "too large" without reading a file that is over the limit. */
async function photoBytes(photo: File | null): Promise<Uint8Array | null | "too_large"> {
  if (!photo) return null;
  if (photo.size > 5 * 1024 * 1024) return "too_large";
  return new Uint8Array(await photo.arrayBuffer());
}
const PHOTO_TOO_LARGE = {
  ok: false as const,
  message: "That photo is larger than 5 MB. Take the photo again or choose a smaller one.",
  field: "photo" as const,
};

export const fetchMyExpenses = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadMyExpenses(context.supabase, context.userId, data.businessId));

export const submitExpenseForm = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    readExpenseForm(data, { jobId: z.string().uuid().toLowerCase(), noReceiptReason: z.string().max(2000) }),
  )
  .handler(async ({ context, data }) => {
    const photo = await photoBytes(data.photo);
    if (photo === "too_large") return PHOTO_TOO_LARGE;
    const { businessId, jobId, noReceiptReason, ...values } = data.fields;
    return submitExpense(context.supabase, context.userId, businessId, jobId, values, photo, noReceiptReason);
  });

export const submitExpenseCorrection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => readExpenseForm(data, { expenseId: z.string().uuid().toLowerCase() }))
  .handler(async ({ context, data }) => {
    const photo = await photoBytes(data.photo);
    if (photo === "too_large") return PHOTO_TOO_LARGE;
    const { businessId, expenseId, ...values } = data.fields;
    return resubmitExpense(context.supabase, context.userId, businessId, expenseId, values, photo);
  });

export const fetchReceiptLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.extend({ expenseId: z.string().uuid().toLowerCase() }).parse(data))
  .handler(async ({ context, data }) =>
    loadReceiptLink(context.supabase, context.userId, data.businessId, data.expenseId),
  );
