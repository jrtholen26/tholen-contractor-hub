// Server-only data access. Every function receives the signed-in person's own database
// client, so row level security decides what they can read or change; nothing here uses
// the service role. A business ID coming from the browser is never trusted: each function
// first confirms an active membership for it.
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import type { OnboardingInput } from "@/lib/auth/schemas";

import {
  roleLabels,
  type AccessContext,
  type MembershipRole,
  type MembershipSummary,
} from "./access";
import {
  demoActivity,
  demoCustomers,
  demoEmployees,
  demoJobs,
  demoUpcoming,
  demoWorkspace,
} from "./demo-data";
import {
  customerColumns,
  customerLabel,
  customerNames,
  type CustomerInput,
  type CustomerWriteResult,
} from "./customers";
import { summarizeJobs } from "./summary";
import type {
  ActivityItem,
  Customer,
  CustomerDetail,
  DashboardSummary,
  Employee,
  Job,
  JobStatus,
  UpcomingWork,
  Workspace,
} from "./types";

type Db = SupabaseClient<Database>;

/** Responses carry isDemo so the browser knows whether dates are ready-made demo text. */
export interface JobsResult { isDemo: boolean; jobs: Job[] }
export interface CustomersResult { isDemo: boolean; customers: Customer[] }
export interface CustomerResult { isDemo: boolean; customer: CustomerDetail | null }
export interface EmployeesResult { isDemo: boolean; employees: Employee[] }
export interface DashboardResult {
  isDemo: boolean;
  summary: DashboardSummary;
  recentJobs: Job[];
  activity: ActivityItem[];
  upcoming: UpcomingWork[];
}

const CLOSED: JobStatus[] = ["completed", "cancelled"];
const statusText: Record<JobStatus, string> = {
  new: "new",
  quoted: "quoted",
  scheduled: "scheduled",
  in_progress: "in progress",
  on_hold: "on hold",
  completed: "completed",
  cancelled: "cancelled",
};

function fail(what: string, error: { message: string }): never {
  console.error(`[data] ${what}: ${error.message}`);
  throw new Error(`Could not load ${what}.`);
}

/**
 * The demonstration business is named explicitly by the DEMO_BUSINESS_ID server setting.
 * With no setting there is no demo environment, and nobody receives fictional records.
 */
export function isDemoBusiness(businessId: string): boolean {
  const demoId = process.env["DEMO_BUSINESS_ID"];
  return Boolean(demoId) && demoId === businessId;
}

export async function loadAccessContext(db: Db, userId: string): Promise<AccessContext> {
  const [profile, memberships] = await Promise.all([
    db.from("profiles").select("email, full_name").eq("id", userId).maybeSingle(),
    db.from("memberships").select("business_id, role, status, created_at").eq("user_id", userId).order("created_at"),
  ]);
  if (profile.error) fail("your account", profile.error);
  if (memberships.error) fail("your memberships", memberships.error);

  const ids = memberships.data.map((row) => row.business_id);
  const names = new Map<string, string>();
  if (ids.length > 0) {
    // Only businesses with an active membership are readable; others stay unnamed.
    const businesses = await db.from("businesses").select("id, name").in("id", ids);
    if (businesses.error) fail("your businesses", businesses.error);
    for (const business of businesses.data) names.set(business.id, business.name);
  }

  const email = profile.data?.email ?? "";
  return {
    user: { id: userId, email, name: profile.data?.full_name ?? email },
    memberships: memberships.data.map(
      (row): MembershipSummary => ({
        businessId: row.business_id,
        businessName: names.get(row.business_id) ?? null,
        role: row.role,
        status: row.status,
      }),
    ),
  };
}

/** Throws unless the signed-in person is an active member of this business. */
export async function requireActiveMembership(
  db: Db,
  userId: string,
  businessId: string,
): Promise<MembershipRole> {
  const { data, error } = await db
    .from("memberships")
    .select("role")
    .eq("business_id", businessId)
    .eq("user_id", userId)
    .eq("status", "active")
    .maybeSingle();
  if (error) fail("your membership", error);
  if (!data) throw new Error("Forbidden: no active membership for this business.");
  return data.role;
}

/**
 * Onboarding. Registers a business through the register_business database function, which
 * alone makes the caller its owner, then saves the details. Safe to repeat: when the person
 * already has an active membership (a refresh, or a retry after the first attempt succeeded
 * but the screen never heard back), no second business is created.
 */
export async function registerBusinessOnce(
  db: Db,
  userId: string,
  input: OnboardingInput,
): Promise<{ businessId: string; created: boolean }> {
  const existing = await db
    .from("memberships")
    .select("business_id, role, created_at")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: false });
  if (existing.error) fail("your memberships", existing.error);

  let businessId: string;
  let created = false;
  const current = existing.data[0];
  if (current) {
    const owned = existing.data.find((row) => row.role === "owner");
    // Already a member somewhere but not an owner: nothing to finish, enter that business.
    if (!owned) return { businessId: current.business_id, created: false };
    businessId = owned.business_id;
  } else {
    const registered = await db.rpc("register_business", { _name: input.name });
    if (registered.error) fail("business registration", registered.error);
    businessId = registered.data;
    created = true;
  }

  const blank = (value: string) => (value === "" ? null : value);
  const saved = await db
    .from("businesses")
    .update({
      name: input.name,
      business_type: input.businessType,
      email: blank(input.email),
      phone: blank(input.phone),
      address_line1: blank(input.addressLine1),
      address_line2: blank(input.addressLine2),
      city: blank(input.city),
      state: blank(input.state),
      postal_code: blank(input.postalCode),
    })
    .eq("id", businessId)
    .select("id");
  if (saved.error) fail("business details", saved.error);
  if (saved.data.length === 0) throw new Error("Could not save business details.");
  return { businessId, created };
}

async function profileNames(db: Db, ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => id !== null))];
  const names = new Map<string, string>();
  if (unique.length === 0) return names;
  const { data, error } = await db.from("profiles").select("id, full_name, email").in("id", unique);
  if (error) fail("team names", error);
  for (const row of data) names.set(row.id, row.full_name ?? row.email ?? "Team member");
  return names;
}

export async function loadWorkspace(db: Db, userId: string, businessId: string): Promise<Workspace> {
  const role = await requireActiveMembership(db, userId, businessId);
  const [business, profile] = await Promise.all([
    db
      .from("businesses")
      .select("id, name, business_type, city, state, phone, email")
      .eq("id", businessId)
      .maybeSingle(),
    db.from("profiles").select("email, full_name").eq("id", userId).maybeSingle(),
  ]);
  if (business.error) fail("the business", business.error);
  if (profile.error) fail("your account", profile.error);
  if (!business.data) throw new Error("Forbidden: no active membership for this business.");

  const email = profile.data?.email ?? "";
  const user = { id: userId, name: profile.data?.full_name ?? email, email, role: roleLabels[role] };
  if (isDemoBusiness(businessId)) {
    return { business: { ...demoWorkspace.business, id: businessId }, user, isDemo: true };
  }
  const row = business.data;
  return {
    business: {
      id: row.id,
      name: row.name,
      trade: row.business_type ?? "",
      location: [row.city, row.state].filter(Boolean).join(", "),
      phone: row.phone ?? "",
      email: row.email ?? "",
    },
    user,
    isDemo: false,
  };
}

interface JobRecord extends Job {
  scheduledStart: string | null;
  location: string;
}

/** Real jobs for one business. scheduledFor holds the raw date; the browser formats it. */
async function readJobs(db: Db, businessId: string): Promise<JobRecord[]> {
  const [jobs, customers, assignments] = await Promise.all([
    db
      .from("jobs")
      .select("id, job_number, title, status, scheduled_start, customer_id, address_line1, city")
      .eq("business_id", businessId)
      .order("updated_at", { ascending: false })
      .limit(1000),
    db.from("customers").select("id, name").eq("business_id", businessId).limit(1000),
    db.from("job_assignments").select("job_id, user_id").eq("business_id", businessId).limit(1000),
  ]);
  if (jobs.error) fail("jobs", jobs.error);
  if (customers.error) fail("customers", customers.error);
  if (assignments.error) fail("assignments", assignments.error);

  const customerNames = new Map(customers.data.map((row) => [row.id, row.name]));
  const names = await profileNames(db, assignments.data.map((row) => row.user_id));
  const assignees = new Map<string, string[]>();
  for (const row of assignments.data) {
    const list = assignees.get(row.job_id) ?? [];
    list.push(names.get(row.user_id) ?? "Team member");
    assignees.set(row.job_id, list);
  }

  return jobs.data.map((row) => ({
    id: row.id,
    number: `J-${row.job_number}`,
    title: row.title,
    customer: customerNames.get(row.customer_id) ?? "Customer",
    status: row.status,
    assignee: assignees.get(row.id)?.join(", ") ?? "Unassigned",
    scheduledFor: row.scheduled_start ?? "",
    scheduledStart: row.scheduled_start,
    location: [row.address_line1, row.city].filter(Boolean).join(", "),
  }));
}

const toJob = ({ scheduledStart: _start, location: _location, ...job }: JobRecord): Job => job;

export async function loadJobs(db: Db, userId: string, businessId: string): Promise<JobsResult> {
  await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return { isDemo: true, jobs: demoJobs };
  return { isDemo: false, jobs: (await readJobs(db, businessId)).map(toJob) };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEMO_READ_ONLY = "Demonstration customers are fictional and can't be changed.";
const MANAGERS_ONLY = "Only owners and office managers can change customers.";
const CUSTOMER_GONE = "That customer no longer exists.";
const HAS_JOBS =
  "This customer has jobs, so it can't be deleted. Deactivate the customer instead to keep the job history.";

export async function loadCustomers(db: Db, userId: string, businessId: string): Promise<CustomersResult> {
  await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return { isDemo: true, customers: demoCustomers };
  // Row level security narrows this further: field employees get only their assigned jobs' customers.
  const customers = await db
    .from("customers")
    .select("id, customer_type, name, contact_name, phone, email, city, is_active")
    .eq("business_id", businessId)
    .order("name")
    .limit(1000);
  if (customers.error) fail("customers", customers.error);
  return {
    isDemo: false,
    customers: customers.data.map((row) => ({
      id: row.id,
      ...customerNames(row),
      phone: row.phone ?? "",
      email: row.email ?? "",
      city: row.city ?? "",
      isActive: row.is_active,
    })),
  };
}

/** One customer with its jobs; null when it does not exist in this business (or is not visible). */
export async function loadCustomer(
  db: Db,
  userId: string,
  businessId: string,
  customerId: string,
): Promise<CustomerResult> {
  await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) {
    const found = demoCustomers.find((customer) => customer.id === customerId);
    if (!found) return { isDemo: true, customer: null };
    const label = customerLabel(found);
    return {
      isDemo: true,
      customer: {
        ...found,
        addressLine1: "",
        addressLine2: "",
        state: "IA",
        postalCode: "",
        notes: "",
        jobs: demoJobs
          .filter((job) => job.customer === label)
          .map(({ id, number, title, status, scheduledFor }) => ({ id, number, title, status, scheduledFor })),
      },
    };
  }
  if (!UUID.test(customerId)) return { isDemo: false, customer: null };

  const [customer, jobs] = await Promise.all([
    db
      .from("customers")
      .select(
        "id, customer_type, name, contact_name, phone, email, address_line1, address_line2, city, state, postal_code, notes, is_active",
      )
      .eq("business_id", businessId)
      .eq("id", customerId)
      .maybeSingle(),
    db
      .from("jobs")
      .select("id, job_number, title, status, scheduled_start")
      .eq("business_id", businessId)
      .eq("customer_id", customerId)
      .order("created_at", { ascending: false })
      .limit(500),
  ]);
  if (customer.error) fail("the customer", customer.error);
  if (jobs.error) fail("the customer's jobs", jobs.error);
  const row = customer.data;
  if (!row) return { isDemo: false, customer: null };
  return {
    isDemo: false,
    customer: {
      id: row.id,
      ...customerNames(row),
      phone: row.phone ?? "",
      email: row.email ?? "",
      addressLine1: row.address_line1 ?? "",
      addressLine2: row.address_line2 ?? "",
      city: row.city ?? "",
      state: row.state ?? "",
      postalCode: row.postal_code ?? "",
      notes: row.notes ?? "",
      isActive: row.is_active,
      jobs: jobs.data.map((job) => ({
        id: job.id,
        number: `J-${job.job_number}`,
        title: job.title,
        status: job.status,
        scheduledFor: job.scheduled_start ?? "",
      })),
    },
  };
}

/** Why this person may not change customers here, or null when they may. The database enforces the same. */
async function customerWriteBlock(db: Db, userId: string, businessId: string): Promise<string | null> {
  const role = await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return DEMO_READ_ONLY;
  return role === "field_employee" ? MANAGERS_ONLY : null;
}

/** Adds a customer, or changes one when customerId is given. The business ID never comes from the record. */
export async function saveCustomer(
  db: Db,
  userId: string,
  businessId: string,
  input: CustomerInput,
  customerId?: string,
): Promise<CustomerWriteResult> {
  const blocked = await customerWriteBlock(db, userId, businessId);
  if (blocked) return { ok: false, message: blocked };
  const columns = customerColumns(input);
  const saved = customerId
    ? await db.from("customers").update(columns).eq("business_id", businessId).eq("id", customerId).select("id")
    : await db.from("customers").insert({ ...columns, business_id: businessId }).select("id");
  if (saved.error) {
    console.error(`[data] save customer: ${saved.error.message}`);
    return { ok: false, message: "We couldn't save this customer. Please try again." };
  }
  const row = saved.data[0];
  return row ? { ok: true, id: row.id } : { ok: false, message: CUSTOMER_GONE };
}

export async function setCustomerActive(
  db: Db,
  userId: string,
  businessId: string,
  customerId: string,
  active: boolean,
): Promise<CustomerWriteResult> {
  const blocked = await customerWriteBlock(db, userId, businessId);
  if (blocked) return { ok: false, message: blocked };
  const saved = await db
    .from("customers")
    .update({ is_active: active })
    .eq("business_id", businessId)
    .eq("id", customerId)
    .select("id");
  if (saved.error) {
    console.error(`[data] customer status: ${saved.error.message}`);
    return { ok: false, message: "We couldn't change this customer's status. Please try again." };
  }
  const row = saved.data[0];
  return row ? { ok: true, id: row.id } : { ok: false, message: CUSTOMER_GONE };
}

/** Deletes a customer that has no jobs. The database itself refuses when jobs exist. */
export async function deleteCustomer(
  db: Db,
  userId: string,
  businessId: string,
  customerId: string,
): Promise<CustomerWriteResult> {
  const blocked = await customerWriteBlock(db, userId, businessId);
  if (blocked) return { ok: false, message: blocked };
  const removed = await db
    .from("customers")
    .delete()
    .eq("business_id", businessId)
    .eq("id", customerId)
    .select("id");
  if (removed.error) {
    if (removed.error.code === "23503") return { ok: false, message: HAS_JOBS };
    console.error(`[data] delete customer: ${removed.error.message}`);
    return { ok: false, message: "We couldn't delete this customer. Please try again." };
  }
  const row = removed.data[0];
  return row ? { ok: true, id: row.id } : { ok: false, message: CUSTOMER_GONE };
}

export async function loadEmployees(db: Db, userId: string, businessId: string): Promise<EmployeesResult> {
  await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) return { isDemo: true, employees: demoEmployees };
  const members = await db
    .from("memberships")
    .select("id, user_id, role, status")
    .eq("business_id", businessId)
    .order("created_at")
    .limit(1000);
  if (members.error) fail("the team", members.error);
  const ids = members.data.map((row) => row.user_id);
  const profiles =
    ids.length > 0
      ? await db.from("profiles").select("id, full_name, email, phone").in("id", ids)
      : { data: [], error: null };
  if (profiles.error) fail("the team", profiles.error);
  const byId = new Map(profiles.data.map((row) => [row.id, row]));
  const statusLabel = { active: "Active", invited: "Invited", inactive: "Inactive" } as const;
  return {
    isDemo: false,
    employees: members.data.map((row) => {
      const profile = byId.get(row.user_id);
      return {
        id: row.id,
        name: profile?.full_name ?? profile?.email ?? "Team member",
        role: roleLabels[row.role],
        phone: profile?.phone ?? "",
        status: statusLabel[row.status],
      };
    }),
  };
}

function describeActivity(eventType: string, details: unknown, job: string): string {
  const to =
    typeof details === "object" && details !== null && "to" in details ? String(details.to) : "";
  switch (eventType) {
    case "job_created":
      return `created ${job}`;
    case "status_changed":
      return `marked ${job} as ${statusText[to as JobStatus] ?? to}`;
    case "assignment_added":
      return `assigned someone to ${job}`;
    case "assignment_removed":
      return `removed someone from ${job}`;
    case "note_added":
      return `added a note to ${job}`;
    default:
      return `updated ${job}`;
  }
}

export async function loadDashboard(db: Db, userId: string, businessId: string): Promise<DashboardResult> {
  await requireActiveMembership(db, userId, businessId);
  if (isDemoBusiness(businessId)) {
    return {
      isDemo: true,
      summary: summarizeJobs(demoJobs),
      recentJobs: demoJobs.slice(0, 6),
      activity: demoActivity,
      upcoming: demoUpcoming,
    };
  }

  const [jobs, activity] = await Promise.all([
    readJobs(db, businessId),
    db
      .from("job_activity")
      .select("id, job_id, actor_id, event_type, details, created_at")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .limit(6),
  ]);
  if (activity.error) fail("recent activity", activity.error);

  const jobLabels = new Map(jobs.map((job) => [job.id, `${job.number} ${job.title}`]));
  const actors = await profileNames(db, activity.data.map((row) => row.actor_id));
  const now = Date.now();
  const upcoming = jobs
    .filter(
      (job) =>
        job.scheduledStart !== null &&
        Date.parse(job.scheduledStart) >= now &&
        !CLOSED.includes(job.status),
    )
    .sort((a, b) => Date.parse(a.scheduledStart ?? "") - Date.parse(b.scheduledStart ?? ""))
    .slice(0, 4);

  return {
    isDemo: false,
    summary: summarizeJobs(jobs),
    recentJobs: jobs.slice(0, 6).map(toJob),
    activity: activity.data.map((row) => ({
      id: row.id,
      actor: (row.actor_id ? actors.get(row.actor_id) : undefined) ?? "A team member",
      description: describeActivity(row.event_type, row.details, jobLabels.get(row.job_id) ?? "a job"),
      time: row.created_at,
    })),
    upcoming: upcoming.map((job) => ({
      id: job.id,
      title: job.title,
      customer: job.customer,
      when: job.scheduledStart ?? "",
      crew: job.assignee,
      location: job.location || "No address",
    })),
  };
}
