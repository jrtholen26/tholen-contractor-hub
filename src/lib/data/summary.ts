import type { DashboardSummary, JobStatus } from "./types";

/** Dashboard counts. Active = every job that is neither completed nor cancelled. */
export function summarizeJobs(jobs: { status: JobStatus }[]): DashboardSummary {
  const count = (status: JobStatus) => jobs.filter((job) => job.status === status).length;
  const completedJobs = count("completed");
  return {
    activeJobs: jobs.length - completedJobs - count("cancelled"),
    scheduledJobs: count("scheduled"),
    jobsInProgress: count("in_progress"),
    completedJobs,
  };
}
