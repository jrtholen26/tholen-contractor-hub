import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { FullPageStatus } from "@/components/common/full-page-status";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { AppShell } from "@/components/layout/app-shell";
import { getActiveBusinessId } from "@/lib/auth/active-business";
import { loadAccess } from "@/lib/auth/gate";
import { decideAccess } from "@/lib/data/access";
import { workspaceQuery } from "@/lib/data/queries";

// The business area. A signed-in person gets in only with an active membership: none sends
// them to onboarding, several without a remembered choice to the business picker.
export const Route = createFileRoute("/_authenticated/_business")({
  beforeLoad: async ({ context }) => {
    const access = await loadAccess(context.queryClient);
    const decision = decideAccess(access.memberships, getActiveBusinessId());
    if (decision.kind === "onboarding") throw redirect({ to: "/onboarding" });
    if (decision.kind === "select") throw redirect({ to: "/select-business" });
    return { membership: decision.membership };
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(workspaceQuery(context.membership.businessId)),
  pendingComponent: () => <FullPageStatus />,
  component: BusinessLayout,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function BusinessLayout() {
  const { membership } = Route.useRouteContext();
  return (
    <AppShell businessId={membership.businessId} role={membership.role}>
      <Outlet />
    </AppShell>
  );
}
