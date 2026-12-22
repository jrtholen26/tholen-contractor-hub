// Domain types shared by the UI and the data layer; every record belongs to one business.

export type JobStatus =
  | "new"
  | "quoted"
  | "scheduled"
  | "in_progress"
  | "on_hold"
  | "completed"
  | "cancelled";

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
  crew: string;
  location: string;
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
