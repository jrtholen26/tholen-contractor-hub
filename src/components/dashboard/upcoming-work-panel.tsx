import { Link } from "@tanstack/react-router";
import { CalendarClock, MapPin, User } from "lucide-react";

import { EmptyState } from "@/components/common/empty-state";
import { Panel } from "@/components/common/panel";
import type { UpcomingWork } from "@/lib/data/types";

export function UpcomingWorkPanel({ items }: { items: UpcomingWork[] }) {
  return (
    <Panel
      title="Upcoming work"
      description="Next visits on the calendar"
      action={
        <Link to="/schedule" className="text-xs font-medium text-primary hover:underline">
          Open schedule
        </Link>
      }
    >
      {items.length === 0 ? <EmptyState>Nothing scheduled yet.</EmptyState> : null}
      <ul className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.id} className="px-4 py-3 sm:px-5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-card-foreground">{item.title}</p>
                <p className="truncate text-xs text-muted-foreground">{item.customer}</p>
              </div>
              {item.day ? (
                <Link
                  to="/schedule"
                  search={{ view: "day", date: item.day }}
                  aria-label={`Open ${item.when} in the schedule`}
                  className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                >
                  <CalendarClock className="size-3.5" aria-hidden="true" />
                  {item.when}
                </Link>
              ) : (
                <p className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-primary">
                  <CalendarClock className="size-3.5" aria-hidden="true" />
                  {item.when}
                </p>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <User className="size-3.5" aria-hidden="true" />
                {item.crew}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5" aria-hidden="true" />
                {item.location}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
