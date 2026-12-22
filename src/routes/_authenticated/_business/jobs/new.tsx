import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { z } from "zod";

import { PageHeader } from "@/components/common/page-header";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { JobForm, JobReadOnlyNotice } from "@/components/jobs/job-form";
import { emptyJobForm, type JobInput } from "@/lib/data/jobs";
import { businessKey, jobOptionsQuery, workspaceQuery } from "@/lib/data/queries";
import { saveJob } from "@/lib/data/repository";

export const Route = createFileRoute("/_authenticated/_business/jobs/new")({
  head: () => ({
    meta: [
      { title: "New job — Tholen Contractor Hub" },
      { name: "description", content: "Create a job, schedule it and assign your team." },
      { property: "og:title", content: "New job — Tholen Contractor Hub" },
      { property: "og:description", content: "Create a job, schedule it and assign your team." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Optional: the customer to start with, when arriving from a customer's page.
  validateSearch: z.object({ customer: z.string().optional() }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(jobOptionsQuery(context.membership.businessId)),
  component: NewJobPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function NewJobPage() {
  const { membership } = Route.useRouteContext();
  const { customer } = Route.useSearch();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));
  const { data: options } = useSuspenseQuery(jobOptionsQuery(membership.businessId));
  const canManage = !workspace.isDemo && membership.role !== "field_employee";
  const preselected = options.customers.find((item) => item.id === customer && item.isActive);

  const submit = async (input: JobInput) => {
    const result = await saveJob(membership.businessId, input);
    if (!result.ok) return result.message;
    await queryClient.invalidateQueries({ queryKey: businessKey(membership.businessId) });
    if (result.notice) toast.warning(result.notice);
    else toast.success("Job created");
    await navigate({ to: "/jobs/$jobId", params: { jobId: result.id }, replace: true });
    return null;
  };

  return (
    <>
      <PageHeader title="New job" description="The job number is assigned automatically when you save." />
      {canManage ? (
        <JobForm
          initial={{ ...emptyJobForm, customerId: preselected?.id ?? "" }}
          options={options}
          submitLabel="Create job"
          cancel={<Link to="/jobs">Cancel</Link>}
          onSubmit={submit}
        />
      ) : (
        <JobReadOnlyNotice isDemo={workspace.isDemo} />
      )}
    </>
  );
}
