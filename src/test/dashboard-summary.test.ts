import { describe, expect, it } from "vitest";

import { summarizeJobs } from "@/lib/data/summary";
import type { Job, JobStatus } from "@/lib/data/types";

const job = (id: string, status: JobStatus): Job => ({
  id,
  number: id,
  title: "Job",
  customer: "Customer",
  status,
  assignee: "Someone",
  scheduledStart: null,
  scheduledFor: "Today",
});

describe("dashboard job KPIs", () => {
  it("counts each status and treats every job not completed or cancelled as active", () => {
    const summary = summarizeJobs([
      job("1", "scheduled"),
      job("2", "scheduled"),
      job("3", "in_progress"),
      job("4", "on_hold"),
      job("5", "completed"),
      job("6", "cancelled"),
      job("7", "new"),
    ]);

    expect(summary).toEqual({
      activeJobs: 5,
      scheduledJobs: 2,
      jobsInProgress: 1,
      completedJobs: 1,
    });
  });
});
