import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { Pill } from "@/components/common/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { employeesQuery } from "@/lib/data/queries";
import type { Employee } from "@/lib/data/types";

export const Route = createFileRoute("/employees")({
  head: () => ({
    meta: [
      { title: "Employees — Tholen Contractor Hub" },
      { name: "description", content: "Your team with each person's role, phone number and where they are today." },
      { property: "og:title", content: "Employees — Tholen Contractor Hub" },
      { property: "og:description", content: "Your team with each person's role, phone number and where they are today." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(employeesQuery),
  component: EmployeesPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

const statusClass: Record<Employee["status"], string> = {
  "On site": "border-warning/40 bg-warning/10 text-warning",
  Available: "border-success/40 bg-success/10 text-success",
  "Off today": "border-border bg-muted text-muted-foreground",
};

function EmployeesPage() {
  const { data: employees } = useSuspenseQuery(employeesQuery);
  return (
    <>
      <PageHeader
        title="Employees"
        description="Read-only list of fictional demonstration employees. Adding and editing employees is not built yet."
      />
      <Panel>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4 sm:pl-5">Name</TableHead>
              <TableHead className="hidden sm:table-cell">Role</TableHead>
              <TableHead className="hidden md:table-cell">Phone</TableHead>
              <TableHead className="pr-5 text-right">Today</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {employees.map((employee) => (
              <TableRow key={employee.id}>
                <TableCell className="pl-4 sm:pl-5">
                  <p className="font-medium text-card-foreground">{employee.name}</p>
                  <p className="text-xs text-muted-foreground sm:hidden">{employee.role}</p>
                </TableCell>
                <TableCell className="hidden text-muted-foreground sm:table-cell">
                  {employee.role}
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">
                  {employee.phone}
                </TableCell>
                <TableCell className="pr-5 text-right">
                  <Pill className={statusClass[employee.status]}>{employee.status}</Pill>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </>
  );
}
