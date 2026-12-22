import { format } from "date-fns";

import { Panel } from "@/components/common/panel";
import { dayAgenda, durationText, timeRange } from "@/lib/data/schedule";
import type { ScheduleJob } from "@/lib/data/types";

import { AgendaJobRow } from "./schedule-job";

/** One day's jobs in time order, with open time between them and unassigned jobs called out. */
export function DayAgenda({ day, jobs, canManage }: { day: Date; jobs: ScheduleJob[]; canManage: boolean }) {
  const unassigned = jobs.filter((job) => job.assignees.length === 0).length;
  const summary = [
    jobs.length === 1 ? "1 job" : `${jobs.length} jobs`,
    ...(canManage && unassigned > 0 ? [`${unassigned} unassigned`] : []),
  ].join(" · ");
  return (
    <Panel title={format(day, "EEEE, MMMM d, yyyy")} description={summary}>
      <ol className="divide-y divide-border">
        {dayAgenda(jobs).map((item) =>
          item.kind === "job" ? (
            <AgendaJobRow key={item.job.id} job={item.job} canManage={canManage} />
          ) : (
            <li
              key={`gap-${item.from}`}
              data-testid="schedule-gap"
              className="bg-background/50 px-4 py-2 text-xs text-muted-foreground sm:px-5"
            >
              Open time · {timeRange(item.from, item.to)} ({durationText(item.minutes)})
            </li>
          ),
        )}
      </ol>
    </Panel>
  );
}
