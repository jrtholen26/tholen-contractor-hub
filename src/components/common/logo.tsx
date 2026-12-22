import { cn } from "@/lib/utils";

/** Product mark; public/favicon.svg carries the same shape. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8 shrink-0", className)}>
      <rect width="32" height="32" rx="7" className="fill-primary" />
      <path d="M8 9h16v4h-6v10h-4V13H8z" className="fill-primary-foreground" />
    </svg>
  );
}
