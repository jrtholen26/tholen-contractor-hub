import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { workspaceQuery } from "@/lib/data/queries";

export const Route = createFileRoute("/_authenticated/_business/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Tholen Contractor Hub" },
      { name: "description", content: "Business profile and account details for your Tholen Contractor Hub workspace." },
      { property: "og:title", content: "Settings — Tholen Contractor Hub" },
      { property: "og:description", content: "Business profile and account details for your Tholen Contractor Hub workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SettingsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:px-5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-card-foreground">{value || "—"}</dd>
    </div>
  );
}

function SettingsPage() {
  const { membership } = Route.useRouteContext();
  const {
    data: { business, user, isDemo },
  } = useSuspenseQuery(workspaceQuery(membership.businessId));

  return (
    <>
      <PageHeader
        title="Settings"
        description={
          isDemo
            ? "Read-only fictional demonstration details. Editing settings is not built yet."
            : "Your business and account details. Editing settings is not built yet."
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Business profile" description="Shown to everyone in this business">
          <dl className="divide-y divide-border">
            <Field label="Business name" value={business.name} />
            <Field label="Business type" value={business.trade} />
            <Field label="Location" value={business.location} />
            <Field label="Phone" value={business.phone} />
            <Field label="Email" value={business.email} />
          </dl>
        </Panel>
        <Panel title="Your account" description="The person currently signed in">
          <dl className="divide-y divide-border">
            <Field label="Name" value={user.name} />
            <Field label="Email" value={user.email} />
            <Field label="Role" value={user.role} />
          </dl>
        </Panel>
      </div>
    </>
  );
}
