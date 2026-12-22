import { Panel } from "@/components/common/panel";
import type { ActivityItem } from "@/lib/data/types";

export function ActivityPanel({ items }: { items: ActivityItem[] }) {
  return (
    <Panel title="Recent activity" description="Latest changes across the business">
      <ol className="divide-y divide-border">
        {items.map((item) => (
          <li key={item.id} className="flex gap-3 px-4 py-3 sm:px-5">
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-sm text-card-foreground">
                <span className="font-medium">{item.actor}</span>{" "}
                <span className="text-muted-foreground">{item.description}</span>
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">{item.time}</p>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
