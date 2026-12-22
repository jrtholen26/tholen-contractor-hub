import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { ChevronRight, Clock, MapPin } from "lucide-react";

import { JobPriorityBadge, JobStatusBadge } from "@/components/common/status-badge";
import { statusEdge } from "@/components/schedule/schedule-job";
import { timeRange } from "@/lib/data/schedule";
import type { ScheduleJob } from "@/lib/data/types";
import { cn } from "@/lib/utils";

interface FieldJobCardProps {
  job: ScheduleJob;
  /** Marks the job the person should head to next. */
  isNext?: boolean;
  /** Shows the day as well as the time, for jobs that are not today. */
  showDay?: boolean;
}

/** One assigned job as a single large tap target: when, what, who for and where. */
export function FieldJobCard({ job, isNext = false, showDay = false }: FieldJobCardProps) {
  const when = job.start
    ? `${showDay ? `${format(new Date(job.start), "EEE, MMM d")} · ` : ""}${timeRange(job.start, job.end)}`
    : "No date yet";

  return (
    <li data-testid="field-job" data-next={isNext ? "true" : undefined}>
      <Link
        to="/jobs/$jobId"
        params={{ jobId: job.id }}
        className={cn(
          "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-l-4 bg-card p-4 shadow-panel outline-hidden transition-colors hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-ring",
          isNext ? "border-primary" : "border-border",
          statusEdge[job.status],
          job.status === "cancelled" && "opacity-60",
        )}
      >
        <div className="min-w-0 space-y-1.5">
          {isNext ? (
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Next up</p>
          ) : null}
          <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {when}
          </p>
          <p className={cn("break-words text-base font-medium leading-snug text-card-foreground", job.status === "cancelled" && "line-through")}>
            {job.title}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {job.number} · {job.customer}
          </p>
          <p className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
            <MapPin className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{job.location || "No service address"}</span>
          </p>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <JobStatusBadge status={job.status} />
            <JobPriorityBadge priority={job.priority} />
          </div>
        </div>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      </Link>
    </li>
  );
}
