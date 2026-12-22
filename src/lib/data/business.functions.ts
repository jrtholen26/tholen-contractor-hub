// Server functions for the signed-in person. requireSupabaseAuth verifies the bearer token
// that attachSupabaseAuth (src/start.ts) sends, and hands each handler a database client
// that acts as that person, so row level security applies to everything below.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { onboardingSchema } from "@/lib/auth/schemas";

import {
  loadAccessContext,
  loadCustomers,
  loadDashboard,
  loadEmployees,
  loadJobs,
  loadWorkspace,
  registerBusinessOnce,
} from "./business.server";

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
