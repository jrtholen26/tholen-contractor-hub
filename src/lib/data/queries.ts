import { queryOptions } from "@tanstack/react-query";

import {
  getAccessContext,
  getCustomers,
  getDashboard,
  getEmployees,
  getJobs,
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
export const customersQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "customers"], queryFn: () => getCustomers(businessId) });
export const employeesQuery = (businessId: string) =>
  queryOptions({ queryKey: ["business", businessId, "employees"], queryFn: () => getEmployees(businessId) });
