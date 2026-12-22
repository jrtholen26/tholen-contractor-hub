import { queryOptions } from "@tanstack/react-query";

import { getCustomers, getDashboard, getEmployees, getJobs, getWorkspace } from "./repository";

export const workspaceQuery = queryOptions({ queryKey: ["workspace"], queryFn: getWorkspace });
export const dashboardQuery = queryOptions({ queryKey: ["dashboard"], queryFn: getDashboard });
export const jobsQuery = queryOptions({ queryKey: ["jobs"], queryFn: getJobs });
export const customersQuery = queryOptions({ queryKey: ["customers"], queryFn: getCustomers });
export const employeesQuery = queryOptions({ queryKey: ["employees"], queryFn: getEmployees });
