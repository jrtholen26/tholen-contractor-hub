import { Link } from "@tanstack/react-router";
import { MapPin, Pencil, Users } from "lucide-react";

import { JobPriorityBadge, JobStatusBadge } from "@/components/common/status-badge";
import { timeRange } from "@/lib/data/schedule";
import type { JobStatus, ScheduleJob } from "@/lib/data/types";
import { cn } from "@/lib/utils";

/** A coloured edge per status, matching the status badges, so a day reads at a glance. */
export const statusEdge: Record<JobStatus, string> = {
  new: "border-l-muted-foreground/60",
  quoted: "border-l-muted-foreground/60",
  scheduled: "border-l-primary",
  in_progress: "border-l-warning",
  completed: "border-l-success",
  on_hold: "border-l-muted-foreground/60",
  cancelled: "border-l-border",
};

/** Who is on the job; a job with nobody on it is called out. */
export function Crew({ job, className }: { job: ScheduleJob; className?: string }) {
  if (job.assignees.length === 0) {
    return (
      <span
        className={cn(
          "inline-flex items-center rounded-md border border-dashed border-warning/60 px-1.5 py-0.5 text-xs font-medium text-warning",
          className,
        )}
      >
        Unassigned
      </span>
    );
  }
  return (
    <span className={cn("flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground", className)}>
      <Users className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{job.assignees.map((assignee) => assignee.name).join(", ")}</span>
    </span>
  );
}

export function JobTitleLink({ job, className }: { job: ScheduleJob; className?: string }) {
  return (
    <Link
      to="/jobs/$jobId"
      params={{ jobId: job.id }}
      className={cn(
        "font-medium text-card-foreground hover:text-primary hover:underline",
        job.status === "cancelled" && "line-through",
        className,
      )}
    >
      {job.title}
    </Link>
  );
}

export function EditJobLink({ job }: { job: ScheduleJob }) {
  return (
    <Link
      to="/jobs/$jobId/edit"
      params={{ jobId: job.id }}
      aria-label={`Edit ${job.number}`}
      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
    >
      <Pencil className="size-3" aria-hidden="true" />
      Edit
    </Link>
  );
}

/** Compact card for one job in a week column. */
export function WeekJobCard({ job }: { job: ScheduleJob }) {
  return (
    <li
      data-testid="schedule-job"
      className={cn(
        "min-w-0 space-y-1 rounded-md border border-l-[3px] border-border bg-background p-2",
        statusEdge[job.status],
        job.status === "cancelled" && "opacity-60",
      )}
    >
      <p className="text-xs font-medium text-muted-foreground">{timeRange(job.start, job.end)}</p>
      <JobTitleLink job={job} className="block break-words text-sm leading-snug" />
      <p className="truncate text-xs text-muted-foreground">
        {job.number} · {job.customer}
      </p>
      <Crew job={job} />
      <div className="flex flex-wrap gap-1 pt-0.5">
        <JobStatusBadge status={job.status} />
        <JobPriorityBadge priority={job.priority} notable />
      </div>
    </li>
  );
}

/** One job on the daily agenda, with room for the address and an edit shortcut. */
export function AgendaJobRow({ job, canManage }: { job: ScheduleJob; canManage: boolean }) {
  return (
    <li
      data-testid="schedule-job"
      className={cn(
        "grid gap-2 border-l-[3px] px-4 py-3 sm:grid-cols-[9.5rem_minmax(0,1fr)_auto] sm:gap-4 sm:px-5",
        statusEdge[job.status],
        job.status === "cancelled" && "opacity-60",
      )}
    >
      <div className="text-sm font-medium text-card-foreground">
        {timeRange(job.start, job.end)}
        {job.end === null ? <span className="block text-xs font-normal text-muted-foreground">No end time</span> : null}
      </div>
      <div className="min-w-0 space-y-1">
        <JobTitleLink job={job} className="block break-words text-sm" />
        <p className="truncate text-xs text-muted-foreground">
          {job.number} · {job.customer}
        </p>
        <Crew job={job} />
        {job.location ? (
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{job.location}</span>
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-start gap-2 sm:flex-col sm:items-end">
        <JobStatusBadge status={job.status} />
        <JobPriorityBadge priority={job.priority} notable />
        {canManage ? <EditJobLink job={job} /> : null}
      </div>
    </li>
  );
}
