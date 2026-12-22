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
  loadEmployees,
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
import { JOB_STATUSES, jobSchema, noteSchema } from "./jobs";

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

export const fetchEmployees = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => businessInput.parse(data))
  .handler(async ({ context, data }) => loadEmployees(context.supabase, context.userId, data.businessId));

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
