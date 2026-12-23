import { useRouterState } from "@tanstack/react-router";

import { DemoBadge } from "@/components/common/demo-badge";
import { cn } from "@/lib/utils";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { MembershipRole } from "@/lib/data/access";
import type { CurrentUser } from "@/lib/data/types";
import { fieldNavItems, isActiveFor, isActivePath, navFor, navItems } from "@/lib/navigation";

import { UserMenu } from "./user-menu";

interface AppHeaderProps {
  user: CurrentUser;
  isDemo: boolean;
  canSwitchBusiness: boolean;
  role: MembershipRole;
}

export function AppHeader({ user, isDemo, canSwitchBusiness, role }: AppHeaderProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const section =
    navFor(role).find((item) => isActiveFor(role, pathname, item.to)) ??
    navItems.find((item) => isActivePath(pathname, item.to)) ??
    fieldNavItems.find((item) => item.to !== "/" && isActivePath(pathname, item.to));
  // On a phone a field employee navigates with the bar at the bottom, so the menu button goes.
  const phoneBar = role === "field_employee";

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-3 sm:px-6">
      <SidebarTrigger className={cn("text-muted-foreground hover:bg-secondary hover:text-foreground", phoneBar && "hidden md:inline-flex")} />
      <div className={cn("h-5 w-px bg-border", phoneBar && "hidden md:block")} aria-hidden="true" />
      <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
        {section?.title ?? "Page not found"}
      </p>
      {isDemo ? <DemoBadge /> : null}
      <UserMenu user={user} canSwitchBusiness={canSwitchBusiness} />
    </header>
  );
}
