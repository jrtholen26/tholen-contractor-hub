import { describe, expect, it } from "vitest";

import { summarizeJobs } from "@/lib/data/repository";
import type { Job, JobStatus } from "@/lib/data/types";

const job = (id: string, status: JobStatus): Job => ({
  id,
  number: id,
  title: "Job",
  customer: "Customer",
  status,
  assignee: "Someone",
  scheduledFor: "Today",
});

describe("dashboard job KPIs", () => {
  it("counts each status and treats every unfinished job as active", () => {
    const summary = summarizeJobs([
      job("1", "scheduled"),
      job("2", "scheduled"),
      job("3", "in_progress"),
      job("4", "on_hold"),
      job("5", "completed"),
    ]);

    expect(summary).toEqual({
      activeJobs: 4,
      scheduledJobs: 2,
      jobsInProgress: 1,
      completedJobs: 1,
    });
  });
});
