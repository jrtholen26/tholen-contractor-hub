// The single data-access seam for screens (through the query options in ./queries.ts).
// Every read goes to a server function that acts as the signed-in person and checks their
// membership of the business; this module only turns raw dates into display text.
import { format, formatDistanceToNow } from "date-fns";

import type { OnboardingInput } from "@/lib/auth/schemas";

import type { AccessContext } from "./access";
import {
  fetchAccessContext,
  fetchCustomers,
  fetchDashboard,
  fetchEmployees,
  fetchJobs,
  fetchWorkspace,
  submitOnboarding,
} from "./business.functions";
import type { Customer, DashboardData, Employee, Job, Workspace } from "./types";

const scheduleText = (iso: string) =>
  iso ? format(new Date(iso), "EEE, MMM d, h:mm a") : "Not scheduled";

const withSchedule = (job: Job): Job => ({ ...job, scheduledFor: scheduleText(job.scheduledFor) });

export function getAccessContext(): Promise<AccessContext> {
  return fetchAccessContext();
}

export function completeOnboarding(input: OnboardingInput) {
  return submitOnboarding({ data: input });
}

export function getWorkspace(businessId: string): Promise<Workspace> {
  return fetchWorkspace({ data: { businessId } });
}

export async function getJobs(businessId: string): Promise<Job[]> {
  const { isDemo, jobs } = await fetchJobs({ data: { businessId } });
  return isDemo ? jobs : jobs.map(withSchedule);
}

export async function getCustomers(businessId: string): Promise<Customer[]> {
  return (await fetchCustomers({ data: { businessId } })).customers;
}

export async function getEmployees(businessId: string): Promise<Employee[]> {
  return (await fetchEmployees({ data: { businessId } })).employees;
}

export async function getDashboard(businessId: string): Promise<DashboardData> {
  const { isDemo, ...data } = await fetchDashboard({ data: { businessId } });
  if (isDemo) return data;
  return {
    summary: data.summary,
    recentJobs: data.recentJobs.map(withSchedule),
    activity: data.activity.map((item) => ({
      ...item,
      time: formatDistanceToNow(new Date(item.time), { addSuffix: true }),
    })),
    upcoming: data.upcoming.map((item) => ({ ...item, when: scheduleText(item.when) })),
  };
}
