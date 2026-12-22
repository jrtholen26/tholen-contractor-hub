import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { z } from "zod";

import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { CustomerStatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { filterCustomers, toStatusFilter, type CustomerStatusFilter } from "@/lib/data/customers";
import { customersQuery, workspaceQuery } from "@/lib/data/queries";

const searchSchema = z.object({ q: z.string().optional(), status: z.string().optional() });

export const Route = createFileRoute("/_authenticated/_business/customers/")({
  head: () => ({
    meta: [
      { title: "Customers — Tholen Contractor Hub" },
      { name: "description", content: "Search, add and manage the customers of your business." },
      { property: "og:title", content: "Customers — Tholen Contractor Hub" },
      { property: "og:description", content: "Search, add and manage the customers of your business." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: searchSchema,
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(customersQuery(context.membership.businessId)),
  component: CustomersPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function CustomersPage() {
  const { membership } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { data: customers } = useSuspenseQuery(customersQuery(membership.businessId));
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));

  const query = search.q ?? "";
  const status = toStatusFilter(search.status);
  const canManage = !workspace.isDemo && membership.role !== "field_employee";
  const shown = filterCustomers(customers, query, status);

  // The search box keeps its own text so fast typing is never lost; every change is applied to
  // the address's latest filters, so two quick changes never overwrite each other.
  const [text, setText] = useState(query);
  const show = (change: { q?: string; status?: CustomerStatusFilter }) =>
    void navigate({
      to: ".",
      search: (previous) => {
        const next = { q: previous.q ?? "", status: toStatusFilter(previous.status), ...change };
        return {
          ...(next.q ? { q: next.q } : {}),
          ...(next.status !== "all" ? { status: next.status } : {}),
        };
      },
      replace: true,
    });

  const description = workspace.isDemo
    ? "Fictional demonstration customers. They can't be changed."
    : membership.role === "field_employee"
      ? "Customers on the jobs assigned to you."
      : "Everyone your business works for.";

  return (
    <>
      <PageHeader
        title="Customers"
        description={description}
        actions={
          canManage ? (
            <Button asChild>
              <Link to="/customers/new">
                <Plus aria-hidden="true" />
                Add Customer
              </Link>
            </Button>
          ) : undefined
        }
      />

      {customers.length === 0 ? (
        <Panel>
          <div className="px-5 py-12 text-center">
            <h2 className="text-base font-semibold text-card-foreground">No customers yet</h2>
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
              {canManage
                ? "Add your first customer to keep their contact details and jobs in one place."
                : "Customers appear here once you're assigned to one of their jobs."}
            </p>
            {canManage ? (
              <Button asChild className="mt-5">
                <Link to="/customers/new">
                  <Plus aria-hidden="true" />
                  Add your first customer
                </Link>
              </Button>
            ) : null}
          </div>
        </Panel>
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search customers"
                placeholder="Search by name, company, email or phone"
                className="pl-9"
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  show({ q: event.target.value });
                }}
              />
            </div>
            <Select value={status} onValueChange={(value) => show({ status: toStatusFilter(value) })}>
              <SelectTrigger aria-label="Filter by status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All customers</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="inactive">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Panel>
            {shown.length === 0 ? (
              <EmptyState>No customers match your search or filter.</EmptyState>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4 sm:pl-5">Customer</TableHead>
                    <TableHead className="hidden md:table-cell">Company</TableHead>
                    <TableHead className="hidden sm:table-cell">Phone</TableHead>
                    <TableHead className="hidden lg:table-cell">Email</TableHead>
                    <TableHead className="pr-4 text-right sm:pr-5">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((customer) => (
                    <TableRow key={customer.id}>
                      <TableCell className="max-w-0 pl-4 sm:pl-5">
                        <Link
                          to="/customers/$customerId"
                          params={{ customerId: customer.id }}
                          className="block truncate font-medium text-card-foreground hover:text-primary hover:underline"
                        >
                          {customer.name}
                        </Link>
                        <p className="truncate text-xs text-muted-foreground md:hidden">{customer.company}</p>
                        <p className="truncate text-xs text-muted-foreground sm:hidden">{customer.phone}</p>
                        <p className="truncate text-xs text-muted-foreground lg:hidden">{customer.email}</p>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground md:table-cell">
                        {customer.company || "—"}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                        {customer.phone || "—"}
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground lg:table-cell">
                        {customer.email || "—"}
                      </TableCell>
                      <TableCell className="w-px pr-4 text-right sm:pr-5">
                        <CustomerStatusBadge active={customer.isActive} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
          <p className="mt-3 text-xs text-muted-foreground">
            Showing {shown.length} of {customers.length}
          </p>
        </>
      )}
    </>
  );
}
