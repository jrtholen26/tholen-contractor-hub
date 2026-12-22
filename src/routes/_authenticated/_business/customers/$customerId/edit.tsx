import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/page-header";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { CustomerForm, CustomerReadOnlyNotice } from "@/components/customers/customer-form";
import { customerLabel, type CustomerInput } from "@/lib/data/customers";
import { businessKey, customerQuery, workspaceQuery } from "@/lib/data/queries";
import { saveCustomer } from "@/lib/data/repository";

export const Route = createFileRoute("/_authenticated/_business/customers/$customerId/edit")({
  head: () => ({
    meta: [
      { title: "Edit customer — Tholen Contractor Hub" },
      { name: "description", content: "Change a customer's contact details, address and notes." },
      { property: "og:title", content: "Edit customer — Tholen Contractor Hub" },
      { property: "og:description", content: "Change a customer's contact details, address and notes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(customerQuery(context.membership.businessId, params.customerId)),
  component: EditCustomerPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function EditCustomerPage() {
  const { membership } = Route.useRouteContext();
  const { customerId } = Route.useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));
  const { data: customer } = useSuspenseQuery(customerQuery(membership.businessId, customerId));
  const canManage = !workspace.isDemo && membership.role !== "field_employee";

  const { id: _id, jobs: _jobs, isActive: _isActive, ...initial } = customer;

  const submit = async (values: CustomerInput) => {
    const result = await saveCustomer(membership.businessId, values, customerId);
    if (!result.ok) return result.message;
    await queryClient.invalidateQueries({ queryKey: businessKey(membership.businessId) });
    toast.success("Customer updated");
    await navigate({ to: "/customers/$customerId", params: { customerId }, replace: true });
    return null;
  };

  return (
    <>
      <PageHeader title={`Edit ${customerLabel(customer)}`} />
      {canManage ? (
        <CustomerForm
          initial={initial}
          submitLabel="Save changes"
          cancel={
            <Link to="/customers/$customerId" params={{ customerId }}>
              Cancel
            </Link>
          }
          onSubmit={submit}
        />
      ) : (
        <CustomerReadOnlyNotice isDemo={workspace.isDemo} />
      )}
    </>
  );
}
