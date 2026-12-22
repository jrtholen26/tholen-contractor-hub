import { Link } from "@tanstack/react-router";

import { Panel } from "@/components/common/panel";
import { JobPriorityBadge, JobStatusBadge } from "@/components/common/status-badge";
import type { ScheduleJob } from "@/lib/data/types";

import { Crew, JobTitleLink } from "./schedule-job";

/** Open jobs that have no date yet, so they are not forgotten while planning the week. */
export function UnscheduledPanel({ jobs, canManage }: { jobs: ScheduleJob[]; canManage: boolean }) {
  if (jobs.length === 0) return null;
  return (
    <Panel
      title="Not scheduled"
      description={jobs.length === 1 ? "1 open job without a date" : `${jobs.length} open jobs without a date`}
      className="mt-6"
    >
      <ul className="divide-y divide-border">
        {jobs.map((job) => (
          <li
            key={job.id}
            data-testid="unscheduled-job"
            className="grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4 sm:px-5"
          >
            <div className="min-w-0 space-y-1">
              <JobTitleLink job={job} className="block break-words text-sm" />
              <p className="truncate text-xs text-muted-foreground">
                {job.number} · {job.customer}
              </p>
              <Crew job={job} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <JobStatusBadge status={job.status} />
              <JobPriorityBadge priority={job.priority} notable />
              {canManage ? (
                <Link
                  to="/jobs/$jobId/edit"
                  params={{ jobId: job.id }}
                  aria-label={`Schedule ${job.number}`}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Schedule
                </Link>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
