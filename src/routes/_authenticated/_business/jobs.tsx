import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { JobsTable } from "@/components/dashboard/jobs-table";
import { jobsQuery, workspaceQuery } from "@/lib/data/queries";

export const Route = createFileRoute("/_authenticated/_business/jobs")({
  head: () => ({
    meta: [
      { title: "Jobs — Tholen Contractor Hub" },
      { name: "description", content: "Every job for your business with its customer, status, assignee and schedule." },
      { property: "og:title", content: "Jobs — Tholen Contractor Hub" },
      { property: "og:description", content: "Every job for your business with its customer, status, assignee and schedule." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(jobsQuery(context.membership.businessId)),
  component: JobsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function JobsPage() {
  const { membership } = Route.useRouteContext();
  const { data: jobs } = useSuspenseQuery(jobsQuery(membership.businessId));
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));
  return (
    <>
      <PageHeader
        title="Jobs"
        description={
          workspace.isDemo
            ? "Read-only list of fictional demonstration jobs. Creating and editing jobs is not built yet."
            : "Jobs for your business. Creating and editing jobs is not built yet."
        }
      />
      <Panel>
        <JobsTable jobs={jobs} />
      </Panel>
    </>
  );
}
