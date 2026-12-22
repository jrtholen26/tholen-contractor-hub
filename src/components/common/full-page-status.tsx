import { Loader2 } from "lucide-react";

/** Neutral screen shown while the session and memberships are being checked. */
export function FullPageStatus({ children = "Loading your workspace…" }: { children?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4" role="status">
      <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {children}
      </p>
    </div>
  );
}
