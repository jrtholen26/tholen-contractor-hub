// Domain types shared by the UI and the data layer; every record belongs to one business.

export type JobStatus =
  | "new"
  | "quoted"
  | "scheduled"
  | "in_progress"
  | "on_hold"
  | "completed"
  | "cancelled";

export type JobPriority = "low" | "normal" | "high" | "urgent";

/** Where the work happens. Kept on the job itself, so it never follows the customer's address. */
export interface JobAddress {
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
}

export interface Business {
  id: string;
  name: string;
  trade: string;
  location: string;
  phone: string;
  email: string;
}

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface Workspace {
  business: Business;
  user: CurrentUser;
  /** True only for the designated demonstration business, whose records are fictional. */
  isDemo: boolean;
}

export interface Job {
  id: string;
  number: string;
  title: string;
  customer: string;
  status: JobStatus;
  assignee: string;
  scheduledFor: string;
  /** The exact scheduled start, for date filters; null when unscheduled (and for demo jobs). */
  scheduledStart: string | null;
}

export interface JobNote {
  id: string;
  author: string;
  body: string;
  createdAt: string;
}

export interface JobDetail {
  id: string;
  number: string;
  title: string;
  description: string;
  status: JobStatus;
  priority: JobPriority;
  address: JobAddress;
  scheduledFor: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  customer: { id: string; label: string; contact: string; phone: string; email: string; isActive: boolean } | null;
  assignees: { userId: string; name: string }[];
  notes: JobNote[];
  activity: ActivityItem[];
}

/** Choices for the job form: this business's customers and its active team members. */
export interface JobOptions {
  /** address: the customer's own address, offered as a starting point for the service address. */
  customers: { id: string; label: string; isActive: boolean; address: JobAddress }[];
  employees: { userId: string; name: string; role: string }[];
}

export interface Customer {
  id: string;
  /** The person: the customer themselves, or the contact at a company. */
  name: string;
  /** Empty for a customer without a company. */
  company: string;
  phone: string;
  email: string;
  city: string;
  isActive: boolean;
}

export interface CustomerJob {
  id: string;
  number: string;
  title: string;
  status: JobStatus;
  scheduledFor: string;
}

export interface CustomerDetail extends Customer {
  addressLine1: string;
  addressLine2: string;
  state: string;
  postalCode: string;
  notes: string;
  jobs: CustomerJob[];
}

export interface Employee {
  id: string;
  name: string;
  role: string;
  phone: string;
  status: string;
}

export interface ActivityItem {
  id: string;
  actor: string;
  description: string;
  time: string;
}

export interface UpcomingWork {
  id: string;
  title: string;
  customer: string;
  when: string;
  /** Local calendar day (yyyy-mm-dd) to open in the schedule; absent for demo entries. */
  day?: string;
  crew: string;
  location: string;
}

/** One job as the schedule shows it. start and end are exact moments; null when unscheduled. */
export interface ScheduleJob {
  id: string;
  number: string;
  title: string;
  customer: string;
  status: JobStatus;
  priority: JobPriority;
  start: string | null;
  end: string | null;
  /** For a field employee this holds only themselves: other people's assignments stay hidden. */
  assignees: { userId: string; name: string }[];
  location: string;
}

export interface ScheduleData {
  isDemo: boolean;
  /** True for owners and office managers, who may filter by employee. */
  canFilter: boolean;
  jobs: ScheduleJob[];
  /** Open jobs that have no date yet. */
  unscheduled: ScheduleJob[];
  /** Active members of this business; empty for field employees. */
  employees: { userId: string; name: string }[];
}

export interface DashboardSummary {
  activeJobs: number;
  scheduledJobs: number;
  jobsInProgress: number;
  completedJobs: number;
}

export interface DashboardData {
  summary: DashboardSummary;
  recentJobs: Job[];
  activity: ActivityItem[];
  upcoming: UpcomingWork[];
}
