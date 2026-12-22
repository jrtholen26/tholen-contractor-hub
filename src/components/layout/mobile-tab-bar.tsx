import { Link, useRouterState } from "@tanstack/react-router";

import type { MembershipRole } from "@/lib/data/access";
import { isActiveFor, navFor } from "@/lib/navigation";
import { cn } from "@/lib/utils";

/** Thumb-reach navigation on phones, in place of the side menu. Hidden on wider screens. */
export function MobileTabBar({ role }: { role: MembershipRole }) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const items = navFor(role);

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto flex max-w-md">
        {items.map((item) => {
          const active = isActiveFor(role, pathname, item.to);
          return (
            <li key={item.to} className="flex-1">
              <Link
                to={item.to}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium outline-hidden focus-visible:bg-secondary",
                  active ? "text-primary" : "text-muted-foreground",
                )}
              >
                <item.icon className="size-5" aria-hidden="true" />
                {item.title}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
