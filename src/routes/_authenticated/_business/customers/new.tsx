import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/page-header";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { CustomerForm, CustomerReadOnlyNotice } from "@/components/customers/customer-form";
import { emptyCustomer, type CustomerInput } from "@/lib/data/customers";
import { businessKey, workspaceQuery } from "@/lib/data/queries";
import { saveCustomer } from "@/lib/data/repository";

export const Route = createFileRoute("/_authenticated/_business/customers/new")({
  head: () => ({
    meta: [
      { title: "Add customer — Tholen Contractor Hub" },
      { name: "description", content: "Add a customer to your business." },
      { property: "og:title", content: "Add customer — Tholen Contractor Hub" },
      { property: "og:description", content: "Add a customer to your business." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: NewCustomerPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function NewCustomerPage() {
  const { membership } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));
  const canManage = !workspace.isDemo && membership.role !== "field_employee";

  const submit = async (values: CustomerInput) => {
    const result = await saveCustomer(membership.businessId, values);
    if (!result.ok) return result.message;
    await queryClient.invalidateQueries({ queryKey: businessKey(membership.businessId) });
    toast.success("Customer added");
    await navigate({ to: "/customers/$customerId", params: { customerId: result.id }, replace: true });
    return null;
  };

  return (
    <>
      <PageHeader title="Add customer" description="Only the name is required. You can fill in the rest later." />
      {canManage ? (
        <CustomerForm
          initial={emptyCustomer}
          submitLabel="Add customer"
          cancel={<Link to="/customers">Cancel</Link>}
          onSubmit={submit}
        />
      ) : (
        <CustomerReadOnlyNotice isDemo={workspace.isDemo} />
      )}
    </>
  );
}
