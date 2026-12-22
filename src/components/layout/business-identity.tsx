import type { Business } from "@/lib/data/types";
import { initials } from "@/lib/navigation";

/** Shows which business the signed-in person is working in. */
export function BusinessIdentity({ business, isDemo }: { business: Business; isDemo: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-sidebar-border bg-sidebar-accent/60 p-2 group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0">
      <div
        className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-accent text-xs font-semibold text-sidebar-accent-foreground"
        aria-hidden="true"
      >
        {initials(business.name)}
      </div>
      <div className="min-w-0 group-data-[collapsible=icon]:hidden">
        <p className="truncate text-sm font-medium text-sidebar-accent-foreground">
          {business.name}
        </p>
        <p className="truncate text-xs text-sidebar-foreground">
          {isDemo ? "Demo business" : business.trade || "Your business"}
        </p>
      </div>
    </div>
  );
}
