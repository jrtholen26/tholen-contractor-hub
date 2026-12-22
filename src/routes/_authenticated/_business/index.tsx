import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Activity, Briefcase, CalendarCheck, CheckCircle2 } from "lucide-react";

import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { ActivityPanel } from "@/components/dashboard/activity-panel";
import { JobsTable } from "@/components/dashboard/jobs-table";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { UpcomingWorkPanel } from "@/components/dashboard/upcoming-work-panel";
import { FieldHome } from "@/components/field/field-home";
import { fieldWindow } from "@/lib/data/field";
import { dashboardQuery, scheduleQuery, workspaceQuery } from "@/lib/data/queries";

export const Route = createFileRoute("/_authenticated/_business/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Tholen Contractor Hub" },
      { name: "description", content: "Active, scheduled, in-progress and completed jobs at a glance, with recent activity and upcoming work." },
      { property: "og:title", content: "Dashboard — Tholen Contractor Hub" },
      { property: "og:description", content: "Active, scheduled, in-progress and completed jobs at a glance, with recent activity and upcoming work." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  // Field employees get their own work for the day; everyone else gets the business dashboard.
  loader: async ({ context }) => {
    const { businessId, role } = context.membership;
    if (role === "field_employee") {
      const span = fieldWindow(new Date());
      await context.queryClient.ensureQueryData(scheduleQuery(businessId, span.from, span.to));
    } else {
      await context.queryClient.ensureQueryData(dashboardQuery(businessId));
    }
  },
  component: HomePage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function HomePage() {
  const { membership } = Route.useRouteContext();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));
  if (membership.role === "field_employee") {
    const firstName = workspace.user.name.trim().split(/\s+/)[0] ?? "";
    return <FieldHome businessId={membership.businessId} firstName={firstName} />;
  }
  return <DashboardPage businessId={membership.businessId} />;
}

function DashboardPage({ businessId }: { businessId: string }) {
  const { data } = useSuspenseQuery(dashboardQuery(businessId));
  const { data: workspace } = useSuspenseQuery(workspaceQuery(businessId));
  const { summary } = data;

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          workspace.isDemo
            ? `Overview of work at ${workspace.business.name}. All figures are fictional demonstration data.`
            : `Overview of work at ${workspace.business.name}.`
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <KpiCard label="Active jobs" value={summary.activeJobs} hint="Not yet completed" icon={Briefcase} />
        <KpiCard label="Scheduled jobs" value={summary.scheduledJobs} hint="Waiting to start" icon={CalendarCheck} />
        <KpiCard label="Jobs in progress" value={summary.jobsInProgress} hint="Crews on site" icon={Activity} />
        <KpiCard label="Completed jobs" value={summary.completedJobs} hint="Finished recently" icon={CheckCircle2} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Panel
          title="Recent jobs"
          description="Most recently updated"
          action={
            <Link to="/jobs" className="text-xs font-medium text-primary hover:underline">
              View all
            </Link>
          }
        >
          <JobsTable jobs={data.recentJobs} />
        </Panel>
        <div className="grid content-start gap-6 md:grid-cols-2 xl:grid-cols-1">
          <UpcomingWorkPanel items={data.upcoming} />
          <ActivityPanel items={data.activity} />
        </div>
      </div>
    </>
  );
}
