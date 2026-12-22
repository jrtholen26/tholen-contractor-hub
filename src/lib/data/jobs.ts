// Job rules shared by the browser and the server: statuses, validation, the form's
// date-and-time fields, list search/filtering and the status moves open to field employees.
// Client-safe.
import { format } from "date-fns";
import { z } from "zod";

import type { Job, JobAddress, JobPriority, JobStatus } from "./types";

export const JOB_STATUSES = [
  "new",
  "quoted",
  "scheduled",
  "in_progress",
  "on_hold",
  "completed",
  "cancelled",
] as const satisfies readonly JobStatus[];

export const jobStatusLabels: Record<JobStatus, string> = {
  new: "New",
  quoted: "Quoted",
  scheduled: "Scheduled",
  in_progress: "In progress",
  on_hold: "On hold",
  completed: "Completed",
  cancelled: "Cancelled",
};

export const JOB_PRIORITIES = ["low", "normal", "high", "urgent"] as const satisfies readonly JobPriority[];

export const jobPriorityLabels: Record<JobPriority, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

export const isJobPriority = (value: string | undefined): value is JobPriority =>
  JOB_PRIORITIES.some((priority) => priority === value);

export const emptyAddress: JobAddress = { addressLine1: "", addressLine2: "", city: "", state: "", postalCode: "" };

/** The address as display lines: street, unit, then "City, State ZIP". Empty when there is none. */
export function addressLines(address: JobAddress): string[] {
  const region = [address.state, address.postalCode].filter(Boolean).join(" ");
  return [address.addressLine1, address.addressLine2, [address.city, region].filter(Boolean).join(", ")].filter(Boolean);
}

export const isJobStatus = (value: string | undefined): value is JobStatus =>
  JOB_STATUSES.some((status) => status === value);

/**
 * The status changes the database allows a field employee to make on an assigned job:
 * from scheduled, in progress or on hold, to in progress, on hold or completed.
 */
export function fieldStatusOptions(current: JobStatus): JobStatus[] {
  const from: JobStatus[] = ["scheduled", "in_progress", "on_hold"];
  const to: JobStatus[] = ["in_progress", "on_hold", "completed"];
  return from.includes(current) ? to.filter((status) => status !== current) : [];
}

const text = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer.`);

const moment = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), { message: "Enter a valid date and time." })
  .transform((value) => new Date(value).toISOString())
  .nullable();

/** What the server accepts for a new or changed job. The business never comes from here. */
export const jobSchema = z
  .object({
    title: z.string().trim().min(1, "Enter a job title.").max(200, "Use 200 characters or fewer."),
    customerId: z.string().uuid("Choose a customer."),
    description: z.string().trim().max(5000, "Use 5000 characters or fewer."),
    status: z.enum(JOB_STATUSES, { message: "Choose a status." }),
    priority: z.enum(JOB_PRIORITIES, { message: "Choose a priority." }),
    addressLine1: text(200),
    addressLine2: text(200),
    city: text(120),
    state: text(120),
    postalCode: text(20),
    scheduledStart: moment,
    scheduledEnd: moment,
    assigneeIds: z.array(z.string().uuid()).max(100),
  })
  .refine((job) => job.scheduledEnd === null || job.scheduledStart !== null, {
    path: ["scheduledEnd"],
    message: "Set a start before an end.",
  })
  .refine(
    (job) =>
      job.scheduledEnd === null || job.scheduledStart === null || job.scheduledEnd > job.scheduledStart,
    { path: ["scheduledEnd"], message: "The end must be after the start." },
  );

export type JobInput = z.infer<typeof jobSchema>;
export const noteSchema = z.string().trim().min(1, "Write a note first.").max(10000, "Use 10,000 characters or fewer.");

export type JobWriteResult =
  | { ok: true; id: string; notice?: string }
  | { ok: false; message: string };

/** The form keeps the schedule as a local date and times; the server gets exact moments. */
export interface JobFormValues extends JobAddress {
  title: string;
  customerId: string;
  description: string;
  status: JobStatus;
  priority: JobPriority;
  date: string;
  startTime: string;
  endTime: string;
  assigneeIds: string[];
}

export const emptyJobForm: JobFormValues = {
  title: "",
  customerId: "",
  description: "",
  status: "new",
  priority: "normal",
  ...emptyAddress,
  date: "",
  startTime: "",
  endTime: "",
  assigneeIds: [],
};

export function scheduleFields(start: string | null, end: string | null) {
  return {
    date: start ? format(new Date(start), "yyyy-MM-dd") : "",
    startTime: start ? format(new Date(start), "HH:mm") : "",
    endTime: end ? format(new Date(end), "HH:mm") : "",
  };
}

const localMoment = (date: string, time: string) => new Date(`${date}T${time}`).toISOString();

/** Checks the form and turns it into what the server accepts, or says what to fix per field. */
export function parseJobForm(
  values: JobFormValues,
): { ok: true; input: JobInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const { date, startTime, endTime } = values;
  if (!date && (startTime || endTime)) errors["date"] = "Choose a date for these times.";
  if (date && !startTime) errors["startTime"] = "Enter a start time.";
  if (date && startTime && endTime && endTime <= startTime) errors["endTime"] = "The end must be after the start.";

  const scheduled = date !== "" && startTime !== "" && Object.keys(errors).length === 0;
  const parsed = jobSchema.safeParse({
    title: values.title,
    customerId: values.customerId,
    description: values.description,
    status: values.status,
    priority: values.priority,
    addressLine1: values.addressLine1,
    addressLine2: values.addressLine2,
    city: values.city,
    state: values.state,
    postalCode: values.postalCode,
    scheduledStart: scheduled ? localMoment(date, startTime) : null,
    scheduledEnd: scheduled && endTime ? localMoment(date, endTime) : null,
    assigneeIds: values.assigneeIds,
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      const field = key === "scheduledStart" ? "date" : key === "scheduledEnd" ? "endTime" : key;
      errors[field] ??= issue.message;
    }
  }
  if (!parsed.success || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: parsed.data };
}

export interface JobFilter {
  query: string;
  status: JobStatus | "all";
  /** Local dates as yyyy-mm-dd; empty for no limit. */
  from: string;
  to: string;
}

/** Search by job number, title or customer, plus status and scheduled-date filters. */
export function filterJobs(jobs: Job[], filter: JobFilter): Job[] {
  const needle = filter.query.trim().toLowerCase();
  return jobs.filter((job) => {
    if (filter.status !== "all" && job.status !== filter.status) return false;
    if (filter.from || filter.to) {
      if (!job.scheduledStart) return false;
      const day = format(new Date(job.scheduledStart), "yyyy-MM-dd");
      if (filter.from && day < filter.from) return false;
      if (filter.to && day > filter.to) return false;
    }
    if (needle === "") return true;
    return [job.number, job.title, job.customer].some((value) => value.toLowerCase().includes(needle));
  });
}
