import { queryOptions } from "@tanstack/react-query";

import {
  getAccessContext,
  getCustomer,
  getCustomers,
  getDashboard,
  getJob,
  getJobOptions,
  getJobs,
  getMyExpenses,
  getSchedule,
  getSettings,
  getTeam,
  getTeamMember,
  getWorkspace,
} from "./repository";

/** Who is signed in and which businesses they belong to. Re-checked often by the page gates. */
export const accessQuery = queryOptions({
  queryKey: ["access"],
  queryFn: getAccessContext,
  staleTime: 10_000,
});

// Every business record is cached under its business ID, so one business never shows another's.
export const workspaceQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "workspace"], queryFn: () => getWorkspace(businessId) });
export const dashboardQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "dashboard"], queryFn: () => getDashboard(businessId) });
export const jobsQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "jobs"], queryFn: () => getJobs(businessId) });
export const jobQuery = (businessId: string, jobId: string) =>
  queryOptions({ queryKey: ["business", businessId, "jobs", jobId], queryFn: () => getJob(businessId, jobId) });
export const jobOptionsQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "job-options"], queryFn: () => getJobOptions(businessId) });
/** from and to are exact moments (the first and last instants of the week being shown). */
export const scheduleQuery = (businessId: string, from: string, to: string) =>
  queryOptions({
    queryKey: ["business", businessId, "schedule", from, to],
    queryFn: () => getSchedule(businessId, from, to),
  });
export const customersQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "customers"], queryFn: () => getCustomers(businessId) });
export const customerQuery = (businessId: string, customerId: string) =>
  queryOptions({
    queryKey: ["business", businessId, "customers", customerId],
    queryFn: () => getCustomer(businessId, customerId),
  });
/** Everything cached for one business: customer changes also show on jobs and the dashboard. */
export const businessKey = (businessId: string) => ["business", businessId] as const;
export const teamQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "team"], queryFn: () => getTeam(businessId) });
export const teamMemberQuery = (businessId: string, memberId: string) =>
  queryOptions({
    queryKey: ["business", businessId, "team", memberId],
    queryFn: () => getTeamMember(businessId, memberId),
  });
export const settingsQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "settings"], queryFn: () => getSettings(businessId) });
/** The signed-in person's own expenses in this business. */
export const myExpensesQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "my-expenses"], queryFn: () => getMyExpenses(businessId) });
