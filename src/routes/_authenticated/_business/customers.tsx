import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { customersQuery, workspaceQuery } from "@/lib/data/queries";

export const Route = createFileRoute("/_authenticated/_business/customers")({
  head: () => ({
    meta: [
      { title: "Customers — Tholen Contractor Hub" },
      { name: "description", content: "Your customers with their main contact, phone number, city and open jobs." },
      { property: "og:title", content: "Customers — Tholen Contractor Hub" },
      { property: "og:description", content: "Your customers with their main contact, phone number, city and open jobs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(customersQuery(context.membership.businessId)),
  component: CustomersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function CustomersPage() {
  const { membership } = Route.useRouteContext();
  const { data: customers } = useSuspenseQuery(customersQuery(membership.businessId));
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));
  return (
    <>
      <PageHeader
        title="Customers"
        description={
          workspace.isDemo
            ? "Read-only list of fictional demonstration customers. Adding and editing customers is not built yet."
            : "Customers of your business. Adding and editing customers is not built yet."
        }
      />
      <Panel>
        {customers.length === 0 ? <EmptyState>No customers yet.</EmptyState> : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4 sm:pl-5">Customer</TableHead>
              <TableHead className="hidden md:table-cell">Contact</TableHead>
              <TableHead className="hidden sm:table-cell">Phone</TableHead>
              <TableHead className="hidden lg:table-cell">City</TableHead>
              <TableHead className="pr-5 text-right">Open jobs</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.map((customer) => (
              <TableRow key={customer.id}>
                <TableCell className="pl-4 sm:pl-5">
                  <p className="font-medium text-card-foreground">{customer.name}</p>
                  <p className="text-xs text-muted-foreground sm:hidden">{customer.phone}</p>
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {customer.contact}
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                  {customer.phone}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {customer.city}
                </TableCell>
                <TableCell className="pr-5 text-right tabular-nums text-card-foreground">
                  {customer.openJobs}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        )}
      </Panel>
    </>
  );
}
