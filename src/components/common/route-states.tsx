import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";

export function RouteError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <div className="rounded-lg border border-border bg-card px-6 py-12 text-center">
      <h2 className="text-base font-semibold text-foreground">This page didn't load</h2>
      <p className="mt-2 text-sm text-muted-foreground">Something went wrong. Please try again.</p>
      <Button
        className="mt-5"
        onClick={() => {
          router.invalidate();
          reset();
        }}
      >
        Try again
      </Button>
    </div>
  );
}

export function RouteNotFound() {
  return (
    <div className="rounded-lg border border-border bg-card px-6 py-12 text-center">
      <h2 className="text-base font-semibold text-foreground">Not found</h2>
      <p className="mt-2 text-sm text-muted-foreground">That record doesn't exist.</p>
      <Button asChild className="mt-5">
        <Link to="/">Back to dashboard</Link>
      </Button>
    </div>
  );
}
