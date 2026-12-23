import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { Notice } from "@/components/common/notice";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { MyExpenses } from "@/components/expenses/my-expenses";
import { myExpensesQuery } from "@/lib/data/queries";

export const Route = createFileRoute("/_authenticated/_business/expenses")({
  head: () => ({
    meta: [
      { title: "My expenses — Tholen Contractor Hub" },
      { name: "description", content: "The expenses you have submitted on jobs, with their review status." },
      { property: "og:title", content: "My expenses — Tholen Contractor Hub" },
      { property: "og:description", content: "The expenses you have submitted on jobs, with their review status." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(myExpensesQuery(context.membership.businessId)),
  component: ExpensesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function ExpensesPage() {
  const { membership } = Route.useRouteContext();
  const { data } = useSuspenseQuery(myExpensesQuery(membership.businessId));

  return (
    <div className="mx-auto w-full max-w-2xl">
      <header className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">My expenses</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What you have submitted, newest first. To add one, open a job and choose Add expense.
        </p>
      </header>
      {data.isDemo ? (
        <Notice tone="info" className="mb-5">
          This is the fictional demonstration business, so there are no expenses to show here.
        </Notice>
      ) : null}
      <MyExpenses businessId={membership.businessId} empty="You haven't submitted any expenses yet." />
    </div>
  );
}
