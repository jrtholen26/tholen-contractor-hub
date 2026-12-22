// The single data-access seam. Screens never import demo data directly: they call these
// functions (through the query options in ./queries.ts). Today each one returns fictional
// demo records; when the database exists, replace each body with a query scoped to the
// signed-in user's business and the screens stay unchanged.
import {
  demoActivity,
  demoCustomers,
  demoEmployees,
  demoJobs,
  demoUpcoming,
  demoWorkspace,
} from "./demo-data";
import type { Customer, DashboardData, Employee, Job, Workspace } from "./types";

/** True while the app is backed by demonstration data rather than a database. */
export const IS_DEMO_DATA = true;

export async function getWorkspace(): Promise<Workspace> {
  return demoWorkspace;
}

export async function getJobs(): Promise<Job[]> {
  return demoJobs;
}

export async function getCustomers(): Promise<Customer[]> {
  return demoCustomers;
}

export async function getEmployees(): Promise<Employee[]> {
  return demoEmployees;
}

export function summarizeJobs(jobs: Job[]) {
  const count = (status: Job["status"]) => jobs.filter((job) => job.status === status).length;
  const scheduledJobs = count("scheduled");
  const jobsInProgress = count("in_progress");
  const completedJobs = count("completed");
  return {
    // Active = everything not yet completed, including jobs on hold.
    activeJobs: jobs.length - completedJobs,
    scheduledJobs,
    jobsInProgress,
    completedJobs,
  };
}

export async function getDashboard(): Promise<DashboardData> {
  const jobs = await getJobs();
  return {
    summary: summarizeJobs(jobs),
    recentJobs: jobs.slice(0, 6),
    activity: demoActivity,
    upcoming: demoUpcoming,
  };
}
