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
export function JobsTable({ jobs }: { jobs: Job[] }) {
  if (jobs.length === 0) return <EmptyState>No jobs yet.</EmptyState>;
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
            <TableCell className="pl-4 sm:pl-5">
              <p className="font-medium text-card-foreground">{job.title}</p>
              <p className="text-xs text-muted-foreground">
                {job.number}
                <span className="md:hidden"> · {job.customer}</span>
              </p>
            </TableCell>
            <TableCell className="hidden text-muted-foreground md:table-cell">
              {job.customer}
            </TableCell>
            <TableCell>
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
