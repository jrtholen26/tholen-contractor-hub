// What a field employee's phone screens need: the span of days their home screen loads, how
// those jobs are grouped around today, which job is next, and the links that hand a phone
// number to the dialler and an address to a maps app. Client-safe; dates are in the viewer's
// own time zone.
import { addDays, startOfDay } from "date-fns";

import { addressLines, jobStatusLabels } from "./jobs";
import { jobsOn } from "./schedule";
import type { JobAddress, JobStatus, ScheduleJob } from "./types";

const DAYS_BACK = 14;
export const DAYS_AHEAD = 42;

/** The span the home screen loads: two weeks back (for work still open) to six weeks ahead. */
export function fieldWindow(now: Date) {
  const today = startOfDay(now);
  return { from: addDays(today, -DAYS_BACK).toISOString(), to: addDays(today, DAYS_AHEAD + 1).toISOString() };
}

const isFinished = (status: JobStatus) => status === "completed" || status === "cancelled";
const notStarted = (status: JobStatus) => status === "new" || status === "quoted" || status === "scheduled";

export interface FieldAgenda {
  /** Everything that starts today, earliest first, finished jobs included. */
  today: ScheduleJob[];
  /** Jobs from earlier days that are still open. */
  earlier: ScheduleJob[];
  /** Open jobs from tomorrow on. */
  upcoming: ScheduleJob[];
  /** The earliest job from today on that has not been started; null when there is none. */
  nextId: string | null;
}

export function fieldAgenda(jobs: ScheduleJob[], now: Date): FieldAgenda {
  const dayStart = startOfDay(now).getTime();
  const tomorrow = addDays(startOfDay(now), 1).getTime();
  const byStart = (a: ScheduleJob, b: ScheduleJob) => Date.parse(a.start ?? "") - Date.parse(b.start ?? "");
  const open = jobs.filter((job) => job.start !== null && !isFinished(job.status)).sort(byStart);

  const today = jobsOn(jobs, now);
  const upcoming = open.filter((job) => Date.parse(job.start ?? "") >= tomorrow);
  const next = [...today, ...upcoming].find((job) => notStarted(job.status));
  return {
    today,
    earlier: open.filter((job) => Date.parse(job.start ?? "") < dayStart),
    upcoming,
    nextId: next?.id ?? null,
  };
}

/** What the button for a status change says, in the words someone on site would use. */
export function fieldMoveLabel(from: JobStatus, to: JobStatus): string {
  if (to === "in_progress") return from === "on_hold" ? "Resume job" : "Start job";
  if (to === "on_hold") return "Put on hold";
  if (to === "completed") return "Complete job";
  return `Mark as ${jobStatusLabels[to].toLowerCase()}`;
}

/** A link the phone's dialler understands, or null when there is no usable number. */
export function telHref(phone: string): string | null {
  // Anything after a letter is an extension or a remark ("ext. 12"), which a dialler can't use.
  const main = phone.split(/[a-z]/i)[0] ?? "";
  const digits = main.replace(/\D/g, "");
  if (digits.length < 3) return null;
  return `tel:${main.trim().startsWith("+") ? "+" : ""}${digits}`;
}

/**
 * A link that opens the address in a maps app: Apple Maps on Apple phones, otherwise Google
 * Maps (which opens the installed app, or the browser). Null when there is no address.
 */
export function mapsUrl(address: JobAddress, apple = false): string | null {
  const lines = addressLines(address);
  if (lines.length === 0) return null;
  const query = encodeURIComponent(lines.join(", "));
  return apple ? `https://maps.apple.com/?q=${query}` : `https://www.google.com/maps/search/?api=1&query=${query}`;
}
