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
  fetchInvitationPreview,
  fetchTeam,
  fetchTeamMember,
  fetchJob,
  fetchJobOptions,
  fetchJobs,
  fetchSchedule,
  fetchWorkspace,
  submitCustomer,
  submitInvitation,
  submitInvitationAcceptance,
  submitInvitationCancellation,
  submitInvitationRenewal,
  submitMemberRole,
  submitMemberStatus,
  submitCustomerRemoval,
  submitCustomerStatus,
  submitJob,
  submitJobAssignments,
  submitJobNote,
  submitJobStatus,
  fetchSettings,
  submitAccount,
  submitBusinessProfile,
  submitOnboarding,
  fetchMyExpenses,
  fetchReceiptLink,
  submitExpenseCorrection,
  submitExpenseForm,
} from "./business.functions";
import type { ExpenseFormValues, ExpenseWriteResult, MyExpensesResult, ReceiptLinkResult } from "./expenses";
import type { AccountInput, BusinessProfileInput, SettingsData, SettingsWriteResult } from "./settings";
import type { CustomerInput, CustomerWriteResult } from "./customers";
import type { JobInput, JobWriteResult } from "./jobs";
import type { JobDetail, JobOptions, JobStatus, ScheduleData } from "./types";
import type { MembershipRole } from "./access";
import type { InviteInput, TeamData, TeamMemberDetail } from "./team";
import type { Customer, CustomerDetail, DashboardData, Job, Workspace } from "./types";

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

export function getTeam(businessId: string): Promise<TeamData> {
  return fetchTeam({ data: { businessId } });
}

export async function getTeamMember(businessId: string, memberId: string): Promise<TeamMemberDetail> {
  const { member } = await fetchTeamMember({ data: { businessId, memberId } });
  if (!member) throw notFound();
  return { ...member, jobs: member.jobs.map((job) => ({ ...job, scheduledFor: scheduleText(job.scheduledFor) })) };
}

export function setMemberRole(businessId: string, memberId: string, role: MembershipRole) {
  return submitMemberRole({ data: { businessId, memberId, role } });
}

export function setMemberActive(businessId: string, memberId: string, active: boolean) {
  return submitMemberStatus({ data: { businessId, memberId, active } });
}

export function invitePerson(businessId: string, invitation: InviteInput) {
  return submitInvitation({ data: { businessId, invitation } });
}

export function renewInvitation(businessId: string, invitationId: string) {
  return submitInvitationRenewal({ data: { businessId, invitationId } });
}

export function cancelInvitation(businessId: string, invitationId: string) {
  return submitInvitationCancellation({ data: { businessId, invitationId } });
}

export function getInvitationPreview(token: string) {
  return fetchInvitationPreview({ data: { token } });
}

export function acceptInvitation(token: string) {
  return submitInvitationAcceptance({ data: { token } });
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

export function getSettings(businessId: string): Promise<SettingsData> {
  return fetchSettings({ data: { businessId } });
}

export function updateBusinessProfile(businessId: string, values: BusinessProfileInput): Promise<SettingsWriteResult> {
  return submitBusinessProfile({ data: { businessId, values } });
}

export function updateAccount(values: AccountInput): Promise<SettingsWriteResult> {
  return submitAccount({ data: { values } });
}

// Expenses: the signed-in person's own, with dates turned into display text.
export async function getMyExpenses(businessId: string): Promise<MyExpensesResult> {
  const result = await fetchMyExpenses({ data: { businessId } });
  return {
    ...result,
    expenses: result.expenses.map((expense) => ({
      ...expense,
      submittedAt: format(new Date(expense.submittedAt), "MMM d, yyyy"),
    })),
  };
}

function expenseForm(businessId: string, values: ExpenseFormValues, photo: Blob | null): FormData {
  const form = new FormData();
  form.set("businessId", businessId);
  form.set("amount", values.amount);
  form.set("vendor", values.vendor);
  form.set("description", values.description);
  form.set("purchaseDate", values.purchaseDate);
  form.set("category", values.category);
  if (photo) form.set("photo", photo, "receipt.jpg");
  return form;
}

export function addExpense(
  businessId: string,
  jobId: string,
  values: ExpenseFormValues,
  photo: Blob | null,
): Promise<ExpenseWriteResult> {
  const form = expenseForm(businessId, values, photo);
  form.set("jobId", jobId);
  form.set("noReceiptReason", "");
  return submitExpenseForm({ data: form });
}

export function fixExpense(
  businessId: string,
  expenseId: string,
  values: ExpenseFormValues,
  photo: Blob | null,
): Promise<ExpenseWriteResult> {
  const form = expenseForm(businessId, values, photo);
  form.set("expenseId", expenseId);
  return submitExpenseCorrection({ data: form });
}

export function getReceiptLink(businessId: string, expenseId: string): Promise<ReceiptLinkResult> {
  return fetchReceiptLink({ data: { businessId, expenseId } });
}
