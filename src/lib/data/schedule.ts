// Schedule rules shared by the weekly and daily views: which week a day belongs to, which jobs
// fall on a day, the employee filter, and the open time between jobs. Client-safe; every date
// here is in the viewer's own time zone.
import { addDays, differenceInMinutes, format, isValid, parse, startOfDay, startOfWeek } from "date-fns";

import type { ScheduleJob } from "./types";

export type ScheduleView = "week" | "day";
export const ALL_EMPLOYEES = "all";
export const UNASSIGNED = "unassigned";

const DAY = "yyyy-MM-dd";

/** The day named in the address (yyyy-mm-dd); today when it is missing or not a real date. */
export function toDay(value: string | undefined, today: Date): Date {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = parse(value, DAY, today);
    if (isValid(parsed)) return startOfDay(parsed);
  }
  return startOfDay(today);
}

export const dayKey = (day: Date) => format(day, DAY);

/** The Sunday-to-Saturday week holding a day; `end` is the first instant of the next week. */
export function weekOf(day: Date) {
  const start = startOfWeek(day);
  return { start, end: addDays(start, 7), days: Array.from({ length: 7 }, (_, index) => addDays(start, index)) };
}

/** "Dec 20 – 26, 2026", or with both months (and years) when the week spans them. */
export function weekLabel(start: Date): string {
  const last = addDays(start, 6);
  if (start.getFullYear() !== last.getFullYear()) return `${format(start, "MMM d, yyyy")} – ${format(last, "MMM d, yyyy")}`;
  if (start.getMonth() !== last.getMonth()) return `${format(start, "MMM d")} – ${format(last, "MMM d, yyyy")}`;
  return `${format(start, "MMM d")} – ${format(last, "d, yyyy")}`;
}

/** Everyone's jobs, one person's jobs, or the jobs nobody is assigned to. */
export function filterByEmployee(jobs: ScheduleJob[], employee: string): ScheduleJob[] {
  if (employee === ALL_EMPLOYEES) return jobs;
  if (employee === UNASSIGNED) return jobs.filter((job) => job.assignees.length === 0);
  return jobs.filter((job) => job.assignees.some((assignee) => assignee.userId === employee));
}

/** The jobs that start on a day, earliest first. */
export function jobsOn(jobs: ScheduleJob[], day: Date): ScheduleJob[] {
  const key = dayKey(day);
  return jobs
    .filter((job) => job.start !== null && dayKey(new Date(job.start)) === key)
    .sort((a, b) => Date.parse(a.start ?? "") - Date.parse(b.start ?? ""));
}

/** "8:00 AM – 10:30 AM", or just the start for a job without an end time. */
export function timeRange(start: string | null, end: string | null): string {
  if (!start) return "Not scheduled";
  const from = format(new Date(start), "h:mm a");
  return end ? `${from} – ${format(new Date(end), "h:mm a")}` : from;
}

export function durationText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours > 0 ? `${hours} hr` : "", rest > 0 ? `${rest} min` : ""].filter(Boolean).join(" ");
}

export type AgendaItem =
  | { kind: "job"; job: ScheduleJob }
  | { kind: "gap"; from: string; to: string; minutes: number };

/**
 * A day's jobs in order, with the open time between them. A gap is only reported where it is
 * known: after a job with an end time, before the next job, and at least `minimum` minutes
 * long. Cancelled jobs take up no time; a job without an end time hides the gap after it.
 */
export function dayAgenda(jobs: ScheduleJob[], minimum = 30): AgendaItem[] {
  const items: AgendaItem[] = [];
  let busyUntil: string | null = null;
  for (const job of jobs) {
    if (job.start === null) continue;
    const counts = job.status !== "cancelled";
    if (counts && busyUntil !== null) {
      const minutes = differenceInMinutes(new Date(job.start), new Date(busyUntil));
      if (minutes >= minimum) items.push({ kind: "gap", from: busyUntil, to: job.start, minutes });
    }
    items.push({ kind: "job", job });
    if (!counts) continue;
    if (job.end === null) busyUntil = null;
    else if (busyUntil === null || Date.parse(job.end) > Date.parse(busyUntil)) busyUntil = job.end;
  }
  return items;
}
