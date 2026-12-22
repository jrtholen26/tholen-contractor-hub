import { Link } from "@tanstack/react-router";
import { format, isSameDay } from "date-fns";

import { dayKey, jobsOn } from "@/lib/data/schedule";
import type { ScheduleJob } from "@/lib/data/types";
import { cn } from "@/lib/utils";

import { WeekJobCard } from "./schedule-job";

interface WeekViewProps {
  days: Date[];
  jobs: ScheduleJob[];
  today: Date;
  /** Kept on the links into the daily view. */
  employee: string | undefined;
}

/** Seven days side by side on wide screens, stacked one under another on small ones. */
export function WeekView({ days, jobs, today, employee }: WeekViewProps) {
  return (
    <div className="grid gap-3 xl:grid-cols-7 xl:gap-0 xl:overflow-hidden xl:rounded-lg xl:border xl:border-border xl:bg-card xl:shadow-panel">
      {days.map((day) => {
        const dayJobs = jobsOn(jobs, day);
        const isToday = isSameDay(day, today);
        return (
          <section
            key={dayKey(day)}
            aria-label={format(day, "EEEE, MMMM d")}
            className="min-w-0 rounded-lg border border-border bg-card xl:rounded-none xl:border-0 xl:border-l xl:first:border-l-0"
          >
            <header className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
              <Link
                to="/schedule"
                search={{ view: "day", date: dayKey(day), ...(employee ? { employee } : {}) }}
                className={cn(
                  "text-sm font-semibold hover:underline",
                  isToday ? "text-primary" : "text-card-foreground",
                )}
              >
                {format(day, "EEE d")}
                {isToday ? <span className="ml-1.5 text-xs font-medium">Today</span> : null}
              </Link>
              <span className="text-xs text-muted-foreground">
                {dayJobs.length === 0 ? "" : dayJobs.length === 1 ? "1 job" : `${dayJobs.length} jobs`}
              </span>
            </header>
            {dayJobs.length === 0 ? (
              <p className="px-3 py-3 text-xs text-muted-foreground xl:min-h-40">No jobs</p>
            ) : (
              <ul className="space-y-2 p-2 xl:min-h-40">
                {dayJobs.map((job) => (
                  <WeekJobCard key={job.id} job={job} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
