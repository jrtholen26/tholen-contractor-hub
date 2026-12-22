import { Link } from "@tanstack/react-router";

import { EmptyState } from "@/components/common/empty-state";
import { JobStatusBadge } from "@/components/common/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Job } from "@/lib/data/types";

/** Jobs list used by the dashboard's recent jobs panel and the Jobs page. */
export function JobsTable({ jobs, empty = "No jobs yet." }: { jobs: Job[]; empty?: string }) {
  if (jobs.length === 0) return <EmptyState>{empty}</EmptyState>;
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-4 sm:pl-5">Job</TableHead>
          <TableHead className="hidden md:table-cell">Customer</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="hidden lg:table-cell">Assigned to</TableHead>
          <TableHead className="hidden pr-5 text-right sm:table-cell">Scheduled</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {jobs.map((job) => (
          <TableRow key={job.id}>
            <TableCell className="w-2/5 max-w-0 pl-4 sm:pl-5">
              <Link
                to="/jobs/$jobId"
                params={{ jobId: job.id }}
                className="block truncate font-medium text-card-foreground hover:text-primary hover:underline"
              >
                {job.title}
              </Link>
              <p className="truncate text-xs text-muted-foreground">
                {job.number}
                <span className="md:hidden"> · {job.customer}</span>
              </p>
              <p className="truncate text-xs text-muted-foreground sm:hidden">{job.scheduledFor}</p>
              <p className="truncate text-xs text-muted-foreground lg:hidden">{job.assignee}</p>
            </TableCell>
            <TableCell className="hidden text-muted-foreground md:table-cell">
              {job.customer}
            </TableCell>
            <TableCell className="w-px">
              <JobStatusBadge status={job.status} />
            </TableCell>
            <TableCell className="hidden text-muted-foreground lg:table-cell">
              {job.assignee}
            </TableCell>
            <TableCell className="hidden whitespace-nowrap pr-5 text-right text-muted-foreground sm:table-cell">
              {job.scheduledFor}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
