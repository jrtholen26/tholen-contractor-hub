import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { addDays, format } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { z } from "zod";

import { Notice } from "@/components/common/notice";
import { PageHeader } from "@/components/common/page-header";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { DayAgenda } from "@/components/schedule/day-agenda";
import { UnscheduledPanel } from "@/components/schedule/unscheduled-panel";
import { WeekView } from "@/components/schedule/week-view";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { scheduleQuery } from "@/lib/data/queries";
import {
  ALL_EMPLOYEES,
  UNASSIGNED,
  dayKey,
  filterByEmployee,
  jobsOn,
  toDay,
  weekLabel,
  weekOf,
  type ScheduleView,
} from "@/lib/data/schedule";

const searchSchema = z.object({
  view: z.string().optional(),
  date: z.string().optional(),
  employee: z.string().optional(),
});

export const Route = createFileRoute("/_authenticated/_business/schedule")({
  head: () => ({
    meta: [
      { title: "Schedule — Tholen Contractor Hub" },
      { name: "description", content: "Weekly and daily calendar of scheduled jobs and who is assigned to them." },
      { property: "og:title", content: "Schedule — Tholen Contractor Hub" },
      { property: "og:description", content: "Weekly and daily calendar of scheduled jobs and who is assigned to them." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ date: search.date }),
  loader: ({ context, deps }) => {
    const week = weekOf(toDay(deps.date, new Date()));
    return context.queryClient.ensureQueryData(
      scheduleQuery(context.membership.businessId, week.start.toISOString(), week.end.toISOString()),
    );
  },
  component: SchedulePage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

interface ScheduleChange {
  view?: ScheduleView;
  /** A day as yyyy-mm-dd; empty for today. */
  date?: string;
  employee?: string;
}

function SchedulePage() {
  const { membership } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();

  const today = toDay(undefined, new Date());
  const day = toDay(search.date, today);
  const week = weekOf(day);
  const view: ScheduleView = search.view === "day" ? "day" : "week";
  const { data } = useSuspenseQuery(
    scheduleQuery(membership.businessId, week.start.toISOString(), week.end.toISOString()),
  );
  const canManage = !data.isDemo && data.canFilter;

  // Only a filter this person may use, for someone on this business's team, is honoured.
  const employee =
    data.canFilter &&
    (search.employee === UNASSIGNED || data.employees.some((item) => item.userId === search.employee))
      ? (search.employee ?? ALL_EMPLOYEES)
      : ALL_EMPLOYEES;
  const jobs = filterByEmployee(data.jobs, employee);
  const unscheduled = filterByEmployee(data.unscheduled, employee);
  const shown = view === "week" ? jobs : jobsOn(jobs, day);

  // Every change is applied to the address's latest values, so quick changes never clash.
  const show = (change: ScheduleChange) =>
    void navigate({
      to: ".",
      search: (previous) => {
        const next = {
          view: previous.view === "day" ? "day" : "week",
          date: previous.date ?? "",
          employee: previous.employee ?? ALL_EMPLOYEES,
          ...change,
        };
        return {
          ...(next.view === "day" ? { view: "day" } : {}),
          ...(next.date ? { date: next.date } : {}),
          ...(next.employee !== ALL_EMPLOYEES ? { employee: next.employee } : {}),
        };
      },
    });
  const step = view === "week" ? 7 : 1;
  const unit = view === "week" ? "week" : "day";
  const move = (days: number) => show({ date: dayKey(addDays(day, days)) });

  const period = view === "week" ? weekLabel(week.start) : format(day, "EEE, MMM d, yyyy");
  const filterName =
    employee === UNASSIGNED
      ? "unassigned jobs"
      : data.employees.find((item) => item.userId === employee)?.name;
  const emptyTitle = view === "week" ? "No jobs scheduled this week" : "No jobs scheduled this day";
  const emptyText = data.isDemo
    ? "The demonstration workspace's fictional jobs have no calendar dates."
    : employee === UNASSIGNED
      ? "Every scheduled job in this period has someone assigned."
      : filterName
        ? `${filterName} has nothing scheduled in this period.`
        : canManage
          ? "Give a job a date and start time and it will appear here."
          : "Jobs assigned to you appear here once they are scheduled.";

  return (
    <>
      <PageHeader
        title="Schedule"
        description={
          data.canFilter
            ? "Scheduled jobs by week or day, and who is assigned to them."
            : "The scheduled jobs assigned to you."
        }
        actions={
          canManage ? (
            <Button asChild>
              <Link to="/jobs/new">
                <Plus aria-hidden="true" />
                New Job
              </Link>
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="icon" aria-label={`Previous ${unit}`} onClick={() => move(-step)}>
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button variant="outline" onClick={() => show({ date: "" })}>
            Today
          </Button>
          <Button variant="outline" size="icon" aria-label={`Next ${unit}`} onClick={() => move(step)}>
            <ChevronRight aria-hidden="true" />
          </Button>
          <h2 aria-live="polite" className="ml-1 text-base font-semibold text-foreground">
            {period}
          </h2>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="schedule-date">Go to date</Label>
            <Input
              id="schedule-date"
              type="date"
              className="w-40"
              value={dayKey(day)}
              onChange={(event) => {
                if (event.target.value) show({ date: event.target.value });
              }}
            />
          </div>
          {data.canFilter ? (
            <div className="space-y-1.5">
              <Label htmlFor="schedule-employee">Employee</Label>
              <Select value={employee} onValueChange={(value) => show({ employee: value })}>
                <SelectTrigger id="schedule-employee" className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_EMPLOYEES}>All employees</SelectItem>
                  <SelectItem value={UNASSIGNED}>Unassigned jobs</SelectItem>
                  {data.employees.map((item) => (
                    <SelectItem key={item.userId} value={item.userId}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div role="group" aria-label="View" className="flex rounded-md border border-input p-0.5">
            {(["week", "day"] as const).map((option) => (
              <Button
                key={option}
                size="sm"
                variant={view === option ? "secondary" : "ghost"}
                aria-pressed={view === option}
                onClick={() => show({ view: option })}
              >
                {option === "week" ? "Week" : "Day"}
              </Button>
            ))}
          </div>
        </div>
      </div>

      {data.isDemo ? (
        <Notice tone="info" className="mb-4">
          This is the fictional demonstration workspace. Its jobs have no calendar dates, so the schedule is empty.
        </Notice>
      ) : null}

      {shown.length === 0 ? (
        <div className="rounded-lg border border-border bg-card px-6 py-12 text-center">
          <CalendarDays className="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
          <h3 className="mt-3 text-base font-semibold text-foreground">{emptyTitle}</h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{emptyText}</p>
          {canManage ? (
            <Button asChild variant="outline" className="mt-5">
              <Link to="/jobs/new">Create a job</Link>
            </Button>
          ) : null}
        </div>
      ) : view === "week" ? (
        <WeekView
          days={week.days}
          jobs={jobs}
          today={today}
          employee={employee === ALL_EMPLOYEES ? undefined : employee}
        />
      ) : (
        <DayAgenda day={day} jobs={shown} canManage={canManage} />
      )}

      <UnscheduledPanel jobs={unscheduled} canManage={canManage} />
    </>
  );
}
