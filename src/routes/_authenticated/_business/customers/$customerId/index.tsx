import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Pencil } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/empty-state";
import { Notice } from "@/components/common/notice";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError } from "@/components/common/route-states";
import { CustomerStatusBadge, JobStatusBadge } from "@/components/common/status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { customerLabel } from "@/lib/data/customers";
import { businessKey, customerQuery, workspaceQuery } from "@/lib/data/queries";
import { removeCustomer, setCustomerActive } from "@/lib/data/repository";

export const Route = createFileRoute("/_authenticated/_business/customers/$customerId/")({
  head: () => ({
    meta: [
      { title: "Customer — Tholen Contractor Hub" },
      { name: "description", content: "A customer's contact details, address, notes and jobs." },
      { property: "og:title", content: "Customer — Tholen Contractor Hub" },
      { property: "og:description", content: "A customer's contact details, address, notes and jobs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(customerQuery(context.membership.businessId, params.customerId)),
  component: CustomerPage,
  errorComponent: RouteError,
  notFoundComponent: CustomerNotFound,
});

function CustomerNotFound() {
  return (
    <div className="rounded-lg border border-border bg-card px-6 py-12 text-center">
      <h2 className="text-base font-semibold text-foreground">Customer not found</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        This customer doesn't exist in your business, or has been deleted.
      </p>
      <Button asChild className="mt-5">
        <Link to="/customers">Back to customers</Link>
      </Button>
    </div>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-card-foreground">{children}</dd>
    </div>
  );
}

function CustomerPage() {
  const { membership } = Route.useRouteContext();
  const { customerId } = Route.useParams();
  const businessId = membership.businessId;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(businessId));
  const { data: customer } = useSuspenseQuery(customerQuery(businessId, customerId));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canManage = !workspace.isDemo && membership.role !== "field_employee";

  const run = async (action: () => Promise<{ ok: true } | { ok: false; message: string }>, fallback: string) => {
    if (pending) return false;
    setPending(true);
    setError(null);
    let done = false;
    try {
      const result = await action();
      if (result.ok) done = true;
      else setError(result.message);
    } catch (problem) {
      console.error(problem);
      setError(fallback);
    }
    setPending(false);
    return done;
  };

  const changeStatus = async (active: boolean) => {
    const done = await run(
      () => setCustomerActive(businessId, customerId, active),
      "We couldn't change this customer's status. Please try again.",
    );
    if (!done) return;
    await queryClient.invalidateQueries({ queryKey: businessKey(businessId) });
    toast.success(active ? "Customer reactivated" : "Customer deactivated");
  };

  const remove = async () => {
    const done = await run(
      () => removeCustomer(businessId, customerId),
      "We couldn't delete this customer. Please try again.",
    );
    if (!done) return;
    toast.success("Customer deleted");
    await navigate({ to: "/customers", replace: true });
    queryClient.removeQueries({ queryKey: customerQuery(businessId, customerId).queryKey });
    await queryClient.invalidateQueries({ queryKey: businessKey(businessId) });
  };

  const address = [
    customer.addressLine1,
    customer.addressLine2,
    [customer.city, customer.state].filter(Boolean).join(", ") + (customer.postalCode ? ` ${customer.postalCode}` : ""),
  ].filter((line) => line.trim() !== "");

  return (
    <>
      <Link
        to="/customers"
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Customers
      </Link>
      <PageHeader
        title={customerLabel(customer)}
        description={customer.company ? `Contact: ${customer.name}` : "Customer"}
        actions={
          canManage ? (
            <Button asChild>
              <Link to="/customers/$customerId/edit" params={{ customerId }}>
                <Pencil aria-hidden="true" />
                Edit
              </Link>
            </Button>
          ) : undefined
        }
      />

      {error ? (
        <Notice tone="error" className="mb-5">
          {error}
        </Notice>
      ) : null}
      {!customer.isActive ? (
        <Notice tone="info" className="mb-5">
          This customer is inactive. Their details and job history are kept.
        </Notice>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel title="Contact" action={<CustomerStatusBadge active={customer.isActive} />}>
            <dl className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <Detail label="Name">{customer.name}</Detail>
              <Detail label="Company">{customer.company || "—"}</Detail>
              <Detail label="Phone">
                {customer.phone ? (
                  <a href={`tel:${customer.phone}`} className="text-primary hover:underline">
                    {customer.phone}
                  </a>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Email">
                {customer.email ? (
                  <a href={`mailto:${customer.email}`} className="text-primary hover:underline">
                    {customer.email}
                  </a>
                ) : (
                  "—"
                )}
              </Detail>
            </dl>
          </Panel>

          <Panel
            title="Jobs"
            description={`${customer.jobs.length} for this customer`}
            action={
              canManage && customer.isActive ? (
                <Link
                  to="/jobs/new"
                  search={{ customer: customerId }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  New job
                </Link>
              ) : undefined
            }
          >
            {customer.jobs.length === 0 ? (
              <EmptyState>No jobs for this customer yet.</EmptyState>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4 sm:pl-5">Job</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden pr-5 text-right sm:table-cell">Scheduled</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customer.jobs.map((job) => (
                    <TableRow key={job.id}>
                      <TableCell className="pl-4 sm:pl-5">
                        <Link
                          to="/jobs/$jobId"
                          params={{ jobId: job.id }}
                          className="font-medium text-card-foreground hover:text-primary hover:underline"
                        >
                          {job.title}
                        </Link>
                        <p className="text-xs text-muted-foreground">{job.number}</p>
                      </TableCell>
                      <TableCell>
                        <JobStatusBadge status={job.status} />
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap pr-5 text-right text-muted-foreground sm:table-cell">
                        {job.scheduledFor}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Address" bodyClassName="p-4 text-sm text-card-foreground sm:p-5">
            {address.length === 0 ? (
              <p className="text-muted-foreground">No address on file.</p>
            ) : (
              address.map((line) => <p key={line}>{line}</p>)
            )}
          </Panel>
          <Panel title="Notes" bodyClassName="p-4 text-sm sm:p-5">
            {customer.notes ? (
              <p className="whitespace-pre-wrap break-words text-card-foreground">{customer.notes}</p>
            ) : (
              <p className="text-muted-foreground">No notes.</p>
            )}
          </Panel>

          {canManage ? (
            <Panel title="Manage" bodyClassName="space-y-4 p-4 sm:p-5">
              <div>
                <p className="text-sm text-muted-foreground">
                  {customer.isActive
                    ? "Deactivate a customer you no longer work with. Nothing is deleted."
                    : "Reactivate this customer to work with them again."}
                </p>
                <Button
                  variant="outline"
                  className="mt-3 w-full"
                  disabled={pending}
                  onClick={() => void changeStatus(!customer.isActive)}
                >
                  {customer.isActive ? "Deactivate customer" : "Reactivate customer"}
                </Button>
              </div>
              <div className="border-t border-border pt-4">
                <p className="text-sm text-muted-foreground">
                  Deleting removes the record for good. Customers with jobs can't be deleted.
                </p>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="outline" className="mt-3 w-full text-destructive hover:text-destructive" disabled={pending}>
                      Delete customer
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete {customerLabel(customer)}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This can't be undone. If the customer has any jobs, nothing is deleted and you can
                        deactivate them instead.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep customer</AlertDialogCancel>
                      <AlertDialogAction onClick={() => void remove()}>Delete</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
