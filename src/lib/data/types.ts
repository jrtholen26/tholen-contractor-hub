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
  name: string;
  contact: string;
  phone: string;
  city: string;
  openJobs: number;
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
