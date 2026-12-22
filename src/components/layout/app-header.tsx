import { useRouterState } from "@tanstack/react-router";

import { DemoBadge } from "@/components/common/demo-badge";
import { SidebarTrigger } from "@/components/ui/sidebar";
import type { CurrentUser } from "@/lib/data/types";
import { isActivePath, navItems } from "@/lib/navigation";

import { UserMenu } from "./user-menu";

interface AppHeaderProps {
  user: CurrentUser;
  isDemo: boolean;
  canSwitchBusiness: boolean;
}

export function AppHeader({ user, isDemo, canSwitchBusiness }: AppHeaderProps) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const section = navItems.find((item) => isActivePath(pathname, item.to));

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-3 sm:px-6">
      <SidebarTrigger className="text-muted-foreground hover:bg-secondary hover:text-foreground" />
      <div className="h-5 w-px bg-border" aria-hidden="true" />
      <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
        {section?.title ?? "Page not found"}
      </p>
      {isDemo ? <DemoBadge /> : null}
      <UserMenu user={user} canSwitchBusiness={canSwitchBusiness} />
    </header>
  );
}
