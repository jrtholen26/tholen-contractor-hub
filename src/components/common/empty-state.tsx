/** Shown inside a panel when a business has no records of that kind yet. */
export function EmptyState({ children }: { children: string }) {
  return <p className="px-5 py-10 text-center text-sm text-muted-foreground">{children}</p>;
}
