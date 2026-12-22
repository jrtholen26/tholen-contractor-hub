// Domain types shared by the UI and the data layer. They describe the shape the
// database is expected to return once it exists; every record belongs to one business.

export type JobStatus = "scheduled" | "in_progress" | "completed" | "on_hold";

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
  status: "On site" | "Available" | "Off today";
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
