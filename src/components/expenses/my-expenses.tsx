import { useSuspenseQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";

import { Notice } from "@/components/common/notice";
import { Button } from "@/components/ui/button";
import { canFixExpense, expenseCategoryLabels, formatCents, type MyExpense } from "@/lib/data/expenses";
import { myExpensesQuery } from "@/lib/data/queries";

import { ExpenseSheet } from "./expense-sheet";
import { ExpenseStatusBadge } from "./expense-status-badge";

const purchaseDay = (date: string) => format(new Date(`${date}T00:00:00`), "MMM d, yyyy");

interface MyExpensesProps {
  businessId: string;
  /** Only this job's expenses, without repeating the job on every card. */
  jobId?: string;
  /** Shown when there is nothing to list; with none, the list renders nothing at all. */
  empty?: string;
}

/** The signed-in person's own expenses: status at a glance, and a way to fix a rejected one. */
export function MyExpenses({ businessId, jobId, empty }: MyExpensesProps) {
  const { data } = useSuspenseQuery(myExpensesQuery(businessId));
  const [fixing, setFixing] = useState<MyExpense | null>(null);
  const expenses = jobId ? data.expenses.filter((expense) => expense.jobId === jobId) : data.expenses;

  if (expenses.length === 0) {
    return empty ? (
      <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
        {empty}
      </p>
    ) : null;
  }

  return (
    <>
      <ul className="space-y-3">
        {expenses.map((expense) => (
          <li
            key={expense.id}
            data-testid="my-expense"
            className="rounded-lg border border-border bg-card p-4 shadow-panel"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words text-base font-medium text-card-foreground">{expense.vendor}</p>
                {jobId ? null : (
                  <p className="mt-0.5 break-words text-sm text-muted-foreground">
                    {expense.jobNumber ? `Job ${expense.jobNumber} · ${expense.jobTitle}` : "A job no longer assigned to you"}
                  </p>
                )}
              </div>
              <p className="shrink-0 text-base font-semibold tabular-nums text-card-foreground">
                {formatCents(expense.amountCents)}
              </p>
            </div>
            {expense.description ? (
              <p className="mt-1.5 line-clamp-2 break-words text-sm text-muted-foreground">{expense.description}</p>
            ) : null}
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
              <ExpenseStatusBadge status={expense.status} />
              <span>{purchaseDay(expense.purchaseDate)}</span>
              <span>{expenseCategoryLabels[expense.category]}</span>
            </div>
            {expense.status === "rejected" ? (
              <div className="mt-3 space-y-3">
                <Notice tone="error">
                  <span className="font-medium">Rejected:</span> {expense.rejectionReason || "No reason given."}
                </Notice>
                {canFixExpense(expense.status) && !data.isDemo ? (
                  <Button className="h-11 w-full text-base" onClick={() => setFixing(expense)}>
                    Fix and resubmit
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {fixing ? (
        <ExpenseSheet
          businessId={businessId}
          job={{ id: fixing.jobId, number: fixing.jobNumber, title: fixing.jobTitle }}
          expense={fixing}
          onClose={() => setFixing(null)}
        />
      ) : null}
    </>
  );
}
