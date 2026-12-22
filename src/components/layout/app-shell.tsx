import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { SidebarProvider } from "@/components/ui/sidebar";
import { activeMemberships, type MembershipRole } from "@/lib/data/access";
import { accessQuery, workspaceQuery } from "@/lib/data/queries";

import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";
import { MobileTabBar } from "./mobile-tab-bar";

/** Main application layout for one business: sidebar (a drawer on phones), header and content. */
export function AppShell({
  businessId,
  role,
  children,
}: {
  businessId: string;
  role: MembershipRole;
  children: ReactNode;
}) {
  const { data: workspace } = useSuspenseQuery(workspaceQuery(businessId));
  const { data: access } = useQuery(accessQuery);
  const canSwitchBusiness = activeMemberships(access?.memberships ?? []).length > 1;

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar business={workspace.business} isDemo={workspace.isDemo} role={role} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader user={workspace.user} isDemo={workspace.isDemo} canSwitchBusiness={canSwitchBusiness} role={role} />
          <main className={role === "field_employee" ? "flex-1 pb-20 md:pb-0" : "flex-1"}>
            <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</div>
          </main>
          {role === "field_employee" ? <MobileTabBar role={role} /> : null}
        </div>
      </div>
    </SidebarProvider>
  );
}
