import type { JobPriority, JobStatus } from "@/lib/data/types";
import { cn } from "@/lib/utils";

const jobStatus: Record<JobStatus, { label: string; className: string }> = {
  new: { label: "New", className: "border-border bg-secondary text-foreground" },
  quoted: { label: "Quoted", className: "border-border bg-secondary text-foreground" },
  scheduled: { label: "Scheduled", className: "border-primary/40 bg-primary/10 text-primary" },
  in_progress: { label: "In progress", className: "border-warning/40 bg-warning/10 text-warning" },
  completed: { label: "Completed", className: "border-success/40 bg-success/10 text-success" },
  on_hold: { label: "On hold", className: "border-border bg-muted text-muted-foreground" },
  cancelled: { label: "Cancelled", className: "border-border bg-muted text-muted-foreground" },
};

export function Pill({ className, children }: { className?: string; children: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const { label, className } = jobStatus[status];
  return <Pill className={className}>{label}</Pill>;
}

const jobPriority: Record<JobPriority, { label: string; className: string }> = {
  low: { label: "Low priority", className: "border-border bg-muted text-muted-foreground" },
  normal: { label: "Normal priority", className: "border-border bg-secondary text-foreground" },
  high: { label: "High priority", className: "border-warning/40 bg-warning/10 text-warning" },
  urgent: { label: "Urgent", className: "border-destructive/50 bg-destructive/15 text-destructive" },
};

/** With `notable`, only high and urgent jobs get a badge, so busy calendars stay readable. */
export function JobPriorityBadge({ priority, notable = false }: { priority: JobPriority; notable?: boolean }) {
  if (notable && (priority === "low" || priority === "normal")) return null;
  const { label, className } = jobPriority[priority];
  return <Pill className={className}>{label}</Pill>;
}

export function CustomerStatusBadge({ active }: { active: boolean }) {
  return active ? (
    <Pill className="border-success/40 bg-success/10 text-success">Active</Pill>
  ) : (
    <Pill className="border-border bg-muted text-muted-foreground">Inactive</Pill>
  );
}
