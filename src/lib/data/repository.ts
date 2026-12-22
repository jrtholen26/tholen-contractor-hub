// The single data-access seam for screens (through the query options in ./queries.ts).
// Every read goes to a server function that acts as the signed-in person and checks their
// membership of the business; this module only turns raw dates into display text.
import { notFound } from "@tanstack/react-router";
import { format, formatDistanceToNow } from "date-fns";

import type { OnboardingInput } from "@/lib/auth/schemas";

import type { AccessContext } from "./access";
import {
  fetchAccessContext,
  fetchCustomer,
  fetchCustomers,
  fetchDashboard,
  fetchEmployees,
  fetchJob,
  fetchJobOptions,
  fetchJobs,
  fetchSchedule,
  fetchWorkspace,
  submitCustomer,
  submitCustomerRemoval,
  submitCustomerStatus,
  submitJob,
  submitJobAssignments,
  submitJobNote,
  submitJobStatus,
  submitOnboarding,
} from "./business.functions";
import type { CustomerInput, CustomerWriteResult } from "./customers";
import type { JobInput, JobWriteResult } from "./jobs";
import type { JobDetail, JobOptions, JobStatus, ScheduleData } from "./types";
import type { Customer, CustomerDetail, DashboardData, Employee, Job, Workspace } from "./types";

const scheduleText = (iso: string) =>
  iso ? format(new Date(iso), "EEE, MMM d, h:mm a") : "Not scheduled";

const withSchedule = (job: Job): Job => ({ ...job, scheduledFor: scheduleText(job.scheduledFor) });

export function getAccessContext(): Promise<AccessContext> {
  return fetchAccessContext();
}

export function completeOnboarding(input: OnboardingInput) {
  return submitOnboarding({ data: input });
}

export function getWorkspace(businessId: string): Promise<Workspace> {
  return fetchWorkspace({ data: { businessId } });
}

export async function getJobs(businessId: string): Promise<Job[]> {
  const { isDemo, jobs } = await fetchJobs({ data: { businessId } });
  return isDemo ? jobs : jobs.map(withSchedule);
}

/** "Tue, Dec 22, 8:00 AM – 10:30 AM" from the exact start and optional end. */
function scheduleRange(start: string | null, end: string | null) {
  if (!start) return "Not scheduled";
  return end ? `${scheduleText(start)} – ${format(new Date(end), "h:mm a")}` : scheduleText(start);
}

export async function getJob(businessId: string, jobId: string): Promise<JobDetail> {
  const { isDemo, job } = await fetchJob({ data: { businessId, jobId } });
  if (!job) throw notFound();
  if (isDemo) return job;
  return {
    ...job,
    scheduledFor: scheduleRange(job.scheduledStart, job.scheduledEnd),
    notes: job.notes.map((note) => ({ ...note, createdAt: format(new Date(note.createdAt), "MMM d, yyyy, h:mm a") })),
    activity: job.activity.map((item) => ({
      ...item,
      time: formatDistanceToNow(new Date(item.time), { addSuffix: true }),
    })),
  };
}

/** Jobs starting from `from` up to (not including) `to`, as exact moments, plus undated open jobs. */
export function getSchedule(businessId: string, from: string, to: string): Promise<ScheduleData> {
  return fetchSchedule({ data: { businessId, from, to } });
}

export function getJobOptions(businessId: string): Promise<JobOptions> {
  return fetchJobOptions({ data: { businessId } });
}

export function saveJob(businessId: string, values: JobInput, jobId?: string): Promise<JobWriteResult> {
  return submitJob({ data: jobId ? { businessId, jobId, values } : { businessId, values } });
}

export function setJobStatus(businessId: string, jobId: string, status: JobStatus): Promise<JobWriteResult> {
  return submitJobStatus({ data: { businessId, jobId, status } });
}

export function addJobNote(businessId: string, jobId: string, body: string): Promise<JobWriteResult> {
  return submitJobNote({ data: { businessId, jobId, body } });
}

export function setJobAssignments(businessId: string, jobId: string, assigneeIds: string[]): Promise<JobWriteResult> {
  return submitJobAssignments({ data: { businessId, jobId, assigneeIds } });
}

export async function getCustomers(businessId: string): Promise<Customer[]> {
  return (await fetchCustomers({ data: { businessId } })).customers;
}

export async function getCustomer(businessId: string, customerId: string): Promise<CustomerDetail> {
  const { isDemo, customer } = await fetchCustomer({ data: { businessId, customerId } });
  if (!customer) throw notFound();
  if (isDemo) return customer;
  return {
    ...customer,
    jobs: customer.jobs.map((job) => ({ ...job, scheduledFor: scheduleText(job.scheduledFor) })),
  };
}

export function saveCustomer(
  businessId: string,
  values: CustomerInput,
  customerId?: string,
): Promise<CustomerWriteResult> {
  return submitCustomer({ data: customerId ? { businessId, customerId, values } : { businessId, values } });
}

export function setCustomerActive(businessId: string, customerId: string, active: boolean): Promise<CustomerWriteResult> {
  return submitCustomerStatus({ data: { businessId, customerId, active } });
}

export function removeCustomer(businessId: string, customerId: string): Promise<CustomerWriteResult> {
  return submitCustomerRemoval({ data: { businessId, customerId } });
}

export async function getEmployees(businessId: string): Promise<Employee[]> {
  return (await fetchEmployees({ data: { businessId } })).employees;
}

export async function getDashboard(businessId: string): Promise<DashboardData> {
  const { isDemo, ...data } = await fetchDashboard({ data: { businessId } });
  if (isDemo) return data;
  return {
    summary: data.summary,
    recentJobs: data.recentJobs.map(withSchedule),
    activity: data.activity.map((item) => ({
      ...item,
      time: formatDistanceToNow(new Date(item.time), { addSuffix: true }),
    })),
    upcoming: data.upcoming.map((item) => ({
      ...item,
      when: scheduleText(item.when),
      ...(item.when ? { day: format(new Date(item.when), "yyyy-MM-dd") } : {}),
    })),
  };
}
