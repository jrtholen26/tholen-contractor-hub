import { CircleAlert, CircleCheck, Info } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

const tones = {
  error: { icon: CircleAlert, className: "border-destructive/40 bg-destructive/10", iconClass: "text-destructive" },
  success: { icon: CircleCheck, className: "border-success/40 bg-success/10", iconClass: "text-success" },
  info: { icon: Info, className: "border-border bg-card", iconClass: "text-primary" },
} as const;

/** Inline message for form results: errors are announced immediately, the rest politely. */
export function Notice({ tone, children, className }: { tone: keyof typeof tones; children: ReactNode; className?: string }) {
  const { icon: Icon, className: toneClass, iconClass } = tones[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("flex gap-2.5 rounded-md border p-3 text-sm text-foreground", toneClass, className)}
    >
      <Icon className={cn("mt-0.5 size-4 shrink-0", iconClass)} aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
