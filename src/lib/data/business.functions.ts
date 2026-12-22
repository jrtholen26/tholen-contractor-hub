// Server functions for the signed-in person. requireSupabaseAuth verifies the bearer token
// that attachSupabaseAuth (src/start.ts) sends, and hands each handler a database client
// that acts as that person, so row level security applies to everything below.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { onboardingSchema } from "@/lib/auth/schemas";

import {
  deleteCustomer,
  loadAccessContext,
  loadCustomer,
  loadCustomers,
  loadDashboard,
  loadEmployees,
  loadJobs,
  loadWorkspace,
  registerBusinessOnce,
  saveCustomer,
  setCustomerActive,
} from "./business.server";
import { customerSchema } from "./customers";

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
