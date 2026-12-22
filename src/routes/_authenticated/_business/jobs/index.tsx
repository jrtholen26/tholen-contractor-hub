import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { z } from "zod";

import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { JobsTable } from "@/components/dashboard/jobs-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { JOB_STATUSES, filterJobs, isJobStatus, jobStatusLabels, type JobFilter } from "@/lib/data/jobs";
import { jobsQuery, workspaceQuery } from "@/lib/data/queries";

const searchSchema = z.object({
  q: z.string().optional(),
  status: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
});
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const Route = createFileRoute("/_authenticated/_business/jobs/")({
  head: () => ({
    meta: [
      { title: "Jobs — Tholen Contractor Hub" },
      { name: "description", content: "Search, schedule and track every job for your business." },
      { property: "og:title", content: "Jobs — Tholen Contractor Hub" },
      { property: "og:description", content: "Search, schedule and track every job for your business." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: searchSchema,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(jobsQuery(context.membership.businessId)),
  component: JobsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function JobsPage() {
  const { membership } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: jobs } = useSuspenseQuery(jobsQuery(membership.businessId));
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));
  const canManage = !workspace.isDemo && membership.role !== "field_employee";

  const filter: JobFilter = {
    query: search.q ?? "",
    status: isJobStatus(search.status) ? search.status : "all",
    from: search.from && DAY.test(search.from) ? search.from : "",
    to: search.to && DAY.test(search.to) ? search.to : "",
  };
  const shown = filterJobs(jobs, filter);

  // The search box keeps its own text so fast typing is never lost; every change is applied to
  // the address's latest filters, so two quick changes never overwrite each other.
  const [text, setText] = useState(filter.query);
  const filtered = text !== "" || filter.query !== "" || filter.status !== "all" || filter.from !== "" || filter.to !== "";
  const show = (change: Partial<JobFilter>) =>
    void navigate({
      to: ".",
      search: (previous) => {
        const next = {
          query: previous.q ?? "",
          status: previous.status ?? "all",
          from: previous.from ?? "",
          to: previous.to ?? "",
          ...change,
        };
        return {
          ...(next.query ? { q: next.query } : {}),
          ...(next.status !== "all" ? { status: next.status } : {}),
          ...(next.from ? { from: next.from } : {}),
          ...(next.to ? { to: next.to } : {}),
        };
      },
      replace: true,
    });

  const description = workspace.isDemo
    ? "Fictional demonstration jobs. They can't be changed."
    : membership.role === "field_employee"
      ? "Jobs assigned to you."
      : "Every job for your business.";

  const newJob = (label: string) => (
    <Button asChild>
      <Link to="/jobs/new">
        <Plus aria-hidden="true" />
        {label}
      </Link>
    </Button>
  );

  return (
    <>
      <PageHeader title="Jobs" description={description} actions={canManage ? newJob("New Job") : undefined} />

      {jobs.length === 0 ? (
        <Panel>
          <div className="px-5 py-12 text-center">
            <h2 className="text-base font-semibold text-card-foreground">No jobs yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              {canManage
                ? "Create your first job to schedule work, assign your team and track progress."
                : "Jobs appear here once they're assigned to you."}
            </p>
            {canManage ? <div className="mt-5">{newJob("Create your first job")}</div> : null}
          </div>
        </Panel>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_11rem_10rem_10rem]">
            <div className="relative self-end">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search jobs"
                placeholder="Search by job number, title or customer"
                className="pl-9"
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  show({ query: event.target.value });
                }}
              />
            </div>
            <div className="self-end">
              <Select
                value={filter.status}
                onValueChange={(value) => show({ status: isJobStatus(value) ? value : "all" })}
              >
                <SelectTrigger aria-label="Filter by status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {JOB_STATUSES.map((status) => (
                    <SelectItem key={status} value={status}>
                      {jobStatusLabels[status]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="from" className="text-xs text-muted-foreground">
                Scheduled from
              </Label>
              <Input
                id="from"
                type="date"
                value={filter.from}
                onChange={(event) => show({ from: event.target.value })}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="to" className="text-xs text-muted-foreground">
                Scheduled to
              </Label>
              <Input
                id="to"
                type="date"
                value={filter.to}
                onChange={(event) => show({ to: event.target.value })}
              />
            </div>
          </div>

          <Panel>
            <JobsTable jobs={shown} empty="No jobs match your search or filters." />
          </Panel>
          <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
            <span>
              Showing {shown.length} of {jobs.length}
            </span>
            {filtered ? (
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => {
                  setText("");
                  show({ query: "", status: "all", from: "", to: "" });
                }}
              >
                Clear filters
              </button>
            ) : null}
          </div>
        </>
      )}
    </>
  );
}
