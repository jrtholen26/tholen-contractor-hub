import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";

import { PageHeader } from "@/components/common/page-header";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { JobForm, JobReadOnlyNotice } from "@/components/jobs/job-form";
import { scheduleFields, type JobInput } from "@/lib/data/jobs";
import { businessKey, jobOptionsQuery, jobQuery, workspaceQuery } from "@/lib/data/queries";
import { saveJob } from "@/lib/data/repository";

export const Route = createFileRoute("/_authenticated/_business/jobs/$jobId/edit")({
  head: () => ({
    meta: [
      { title: "Edit job — Tholen Contractor Hub" },
      { name: "description", content: "Change a job's details, schedule, status and assignments." },
      { property: "og:title", content: "Edit job — Tholen Contractor Hub" },
      { property: "og:description", content: "Change a job's details, schedule, status and assignments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(jobQuery(context.membership.businessId, params.jobId)),
      context.queryClient.ensureQueryData(jobOptionsQuery(context.membership.businessId)),
    ]),
  component: EditJobPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function EditJobPage() {
  const { membership } = Route.useRouteContext();
  const { jobId } = Route.useParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(membership.businessId));
  const { data: job } = useSuspenseQuery(jobQuery(membership.businessId, jobId));
  const { data: options } = useSuspenseQuery(jobOptionsQuery(membership.businessId));
  const canManage = !workspace.isDemo && membership.role !== "field_employee";

  const submit = async (input: JobInput) => {
    const result = await saveJob(membership.businessId, input, jobId);
    if (!result.ok) return result.message;
    await queryClient.invalidateQueries({ queryKey: businessKey(membership.businessId) });
    if (result.notice) toast.warning(result.notice);
    else toast.success("Job updated");
    await navigate({ to: "/jobs/$jobId", params: { jobId }, replace: true });
    return null;
  };

  return (
    <>
      <PageHeader title={`Edit ${job.number}`} description={job.title} />
      {canManage ? (
        <JobForm
          initial={{
            title: job.title,
            customerId: job.customer?.id ?? "",
            description: job.description,
            status: job.status,
            priority: job.priority,
            ...job.address,
            ...scheduleFields(job.scheduledStart, job.scheduledEnd),
            assigneeIds: job.assignees.map((assignee) => assignee.userId),
          }}
          options={options}
          {...(job.customer ? { currentCustomerId: job.customer.id } : {})}
          submitLabel="Save changes"
          cancel={
            <Link to="/jobs/$jobId" params={{ jobId }}>
              Cancel
            </Link>
          }
          onSubmit={submit}
        />
      ) : (
        <JobReadOnlyNotice isDemo={workspace.isDemo} />
      )}
    </>
  );
}
