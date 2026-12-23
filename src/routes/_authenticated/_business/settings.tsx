import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/common/page-header";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { AccountPanel } from "@/components/settings/account-panel";
import { BusinessProfilePanel } from "@/components/settings/business-profile-panel";
import { settingsQuery } from "@/lib/data/queries";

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
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(settingsQuery(context.membership.businessId)),
  component: SettingsPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function SettingsPage() {
  const { membership } = Route.useRouteContext();
  const { data: settings } = useSuspenseQuery(settingsQuery(membership.businessId));

  return (
    <>
      <PageHeader
        title="Settings"
        description={
          settings.canEditBusiness
            ? "Keep your business profile and your own account details up to date."
            : "Your business's profile and your own account details."
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <BusinessProfilePanel settings={settings} />
        <AccountPanel account={settings.account} />
      </div>
    </>
  );
}
