import type { LucideIcon } from "lucide-react";

import { PageHeader } from "./page-header";

interface PlaceholderPageProps {
  title: string;
  description: string;
  icon: LucideIcon;
  planned: string[];
}

/** A clearly labelled stand-in for a section that has not been built yet. */
export function PlaceholderPage({ title, description, icon: Icon, planned }: PlaceholderPageProps) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <div className="rounded-lg border border-dashed border-border bg-card/40 px-6 py-14 text-center">
        <div className="mx-auto flex size-11 items-center justify-center rounded-lg border border-border bg-card">
          <Icon className="size-5 text-primary" aria-hidden="true" />
        </div>
        <p className="mt-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Placeholder page
        </p>
        <h2 className="mt-1 text-base font-semibold text-foreground">{title} is not built yet</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          This destination exists so the navigation is complete. Planned for this section:
        </p>
        <ul className="mx-auto mt-4 max-w-sm space-y-1.5 text-left text-sm text-muted-foreground">
          {planned.map((item) => (
            <li key={item} className="flex gap-2">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
