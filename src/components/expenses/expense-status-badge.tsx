import { Pill } from "@/components/common/status-badge";
import { expenseStatusLabels, type ExpenseStatus } from "@/lib/data/expenses";

const styles: Record<ExpenseStatus, string> = {
  submitted: "border-primary/40 bg-primary/10 text-primary",
  approved: "border-success/40 bg-success/10 text-success",
  rejected: "border-destructive/50 bg-destructive/15 text-destructive",
  voided: "border-border bg-muted text-muted-foreground",
};

export function ExpenseStatusBadge({ status }: { status: ExpenseStatus }) {
  return <Pill className={styles[status]}>{expenseStatusLabels[status]}</Pill>;
}
