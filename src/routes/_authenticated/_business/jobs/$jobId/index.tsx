import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Loader2, Pencil } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/empty-state";
import { Notice } from "@/components/common/notice";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError } from "@/components/common/route-states";
import { JobPriorityBadge, JobStatusBadge } from "@/components/common/status-badge";
import { FieldJobView } from "@/components/field/field-job-view";
import { AssigneePicker } from "@/components/jobs/assignee-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  JOB_STATUSES,
  addressLines,
  fieldStatusOptions,
  isJobStatus,
  jobStatusLabels,
  noteSchema,
  type JobWriteResult,
} from "@/lib/data/jobs";
import { businessKey, jobOptionsQuery, jobQuery, myExpensesQuery, workspaceQuery } from "@/lib/data/queries";
import { addJobNote, setJobAssignments, setJobStatus } from "@/lib/data/repository";
import type { JobStatus } from "@/lib/data/types";

export const Route = createFileRoute("/_authenticated/_business/jobs/$jobId/")({
  head: () => ({
    meta: [
      { title: "Job — Tholen Contractor Hub" },
      { name: "description", content: "A job's details, schedule, team, notes and history." },
      { property: "og:title", content: "Job — Tholen Contractor Hub" },
      { property: "og:description", content: "A job's details, schedule, team, notes and history." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async ({ context, params }) => {
    const { businessId, role } = context.membership;
    // The phone job screen also lists the person's own expenses on this job.
    await Promise.all([
      context.queryClient.ensureQueryData(jobQuery(businessId, params.jobId)),
      role === "field_employee" ? context.queryClient.ensureQueryData(myExpensesQuery(businessId)) : null,
    ]);
  },
  component: JobPage,
  errorComponent: RouteError,
  notFoundComponent: JobNotFound,
});

function JobNotFound() {
  return (
    <div className="rounded-lg border border-border bg-card px-6 py-12 text-center">
      <h2 className="text-base font-semibold text-foreground">Job not found</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        This job doesn't exist in your business, or it isn't assigned to you.
      </p>
      <Button asChild className="mt-5">
        <Link to="/jobs">Back to jobs</Link>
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

function JobPage() {
  const { membership } = Route.useRouteContext();
  const { jobId } = Route.useParams();
  // Field employees get the phone-first job screen; owners and office managers manage the job.
  return membership.role === "field_employee" ? (
    <FieldJobView businessId={membership.businessId} jobId={jobId} />
  ) : (
    <ManagerJobPage />
  );
}

function ManagerJobPage() {
  const { membership } = Route.useRouteContext();
  const { jobId } = Route.useParams();
  const businessId = membership.businessId;
  const queryClient = useQueryClient();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(businessId));
  const { data: job } = useSuspenseQuery(jobQuery(businessId, jobId));
  const isFieldEmployee = membership.role === "field_employee";
  const canManage = !workspace.isDemo && !isFieldEmployee;

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  // The team list is only needed, and only available, to people who manage assignments.
  const options = useQuery({ ...jobOptionsQuery(businessId), enabled: canManage && assigning });

  /** Runs one change; reports a refusal on the page and reloads what the change touches. */
  const run = async (action: () => Promise<JobWriteResult>, fallback: string, success: string) => {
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
    if (done) {
      await queryClient.invalidateQueries({ queryKey: businessKey(businessId) });
      toast.success(success);
    }
    setPending(false);
    return done;
  };

  const changeStatus = (status: JobStatus) =>
    void run(
      () => setJobStatus(businessId, jobId, status),
      "We couldn't change the status. Please try again.",
      `Status changed to ${jobStatusLabels[status]}`,
    );

  const submitNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = noteSchema.safeParse(note);
    if (!parsed.success) {
      setNoteError(parsed.error.issues[0]?.message ?? "Write a note first.");
      return;
    }
    setNoteError(null);
    const done = await run(
      () => addJobNote(businessId, jobId, parsed.data),
      "We couldn't save your note. Please try again.",
      "Note added",
    );
    if (done) setNote("");
  };

  const openAssignments = () => {
    setChosen(job.assignees.map((assignee) => assignee.userId));
    setAssigning(true);
  };
  const saveAssignments = async () => {
    const done = await run(
      () => setJobAssignments(businessId, jobId, chosen),
      "We couldn't save the assignments. Please try again.",
      "Assignments updated",
    );
    setAssigning(false);
    return done;
  };

  const fieldMoves = fieldStatusOptions(job.status);
  const serviceAddress = addressLines(job.address);

  return (
    <>
      <Link
        to="/jobs"
        className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Jobs
      </Link>
      <PageHeader
        title={job.title}
        description={`Job ${job.number}`}
        actions={
          canManage ? (
            <Button asChild>
              <Link to="/jobs/$jobId/edit" params={{ jobId }}>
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

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel title="Details" action={<JobStatusBadge status={job.status} />}>
            <dl className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <Detail label="Customer">
                {job.customer ? (
                  <>
                    <Link
                      to="/customers/$customerId"
                      params={{ customerId: job.customer.id }}
                      className="font-medium text-primary hover:underline"
                    >
                      {job.customer.label}
                    </Link>
                    {job.customer.isActive ? null : <span className="text-muted-foreground"> (inactive)</span>}
                    {job.customer.contact ? <span className="block">{job.customer.contact}</span> : null}
                    {job.customer.phone ? (
                      <a href={`tel:${job.customer.phone}`} className="block text-primary hover:underline">
                        {job.customer.phone}
                      </a>
                    ) : null}
                    {job.customer.email ? (
                      <a href={`mailto:${job.customer.email}`} className="block text-primary hover:underline">
                        {job.customer.email}
                      </a>
                    ) : null}
                  </>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Scheduled">{job.scheduledFor}</Detail>
              <Detail label="Priority">
                <JobPriorityBadge priority={job.priority} />
              </Detail>
              <Detail label="Service address">
                {serviceAddress.length > 0 ? (
                  serviceAddress.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))
                ) : (
                  <span className="text-muted-foreground">No service address.</span>
                )}
              </Detail>
              <div className="min-w-0 sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Description</dt>
                <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-card-foreground">
                  {job.description || <span className="text-muted-foreground">No description.</span>}
                </dd>
              </div>
            </dl>
          </Panel>

          <Panel title="Notes" description="Internal notes, visible to your team only">
            {workspace.isDemo ? null : (
              <form onSubmit={submitNote} noValidate className="space-y-2 border-b border-border p-4 sm:p-5">
                <Label htmlFor="note">Add a note</Label>
                <Textarea
                  id="note"
                  rows={3}
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    setNoteError(null);
                  }}
                  aria-invalid={noteError ? true : undefined}
                />
                {noteError ? <p className="text-xs text-destructive">{noteError}</p> : null}
                <div className="flex justify-end">
                  <Button type="submit" variant="outline" disabled={pending}>
                    {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                    Add note
                  </Button>
                </div>
              </form>
            )}
            {job.notes.length === 0 ? (
              <EmptyState>No notes yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {job.notes.map((item) => (
                  <li key={item.id} className="px-4 py-3 sm:px-5">
                    <p className="whitespace-pre-wrap break-words text-sm text-card-foreground">{item.body}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.author} · {item.createdAt}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Activity" description="Everything that has happened on this job">
            {job.activity.length === 0 ? (
              <EmptyState>No activity yet.</EmptyState>
            ) : (
              <ol className="divide-y divide-border">
                {job.activity.map((item) => (
                  <li key={item.id} className="flex gap-3 px-4 py-3 sm:px-5">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm text-card-foreground">
                        <span className="font-medium">{item.actor}</span>{" "}
                        <span className="text-muted-foreground">{item.description}</span>
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{item.time}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Status" bodyClassName="space-y-3 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
              Current status
              <JobStatusBadge status={job.status} />
            </div>
            {canManage ? (
              <div className="space-y-1.5">
                <Label htmlFor="status">Change status</Label>
                <Select
                  value={job.status}
                  disabled={pending}
                  onValueChange={(value) => {
                    if (isJobStatus(value) && value !== job.status) changeStatus(value);
                  }}
                >
                  <SelectTrigger id="status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {JOB_STATUSES.map((status) => (
                      <SelectItem key={status} value={status}>
                        {jobStatusLabels[status]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : workspace.isDemo ? null : fieldMoves.length > 0 ? (
              <div className="grid gap-2">
                {fieldMoves.map((status) => (
                  <Button key={status} variant="outline" disabled={pending} onClick={() => changeStatus(status)}>
                    Mark as {jobStatusLabels[status].toLowerCase()}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Only an owner or office manager can change the status of a job that is{" "}
                {jobStatusLabels[job.status].toLowerCase()}.
              </p>
            )}
          </Panel>

          <Panel
            title="Assigned employees"
            action={
              canManage ? (
                <button
                  type="button"
                  className="text-xs font-medium text-primary hover:underline"
                  onClick={openAssignments}
                >
                  Manage
                </button>
              ) : undefined
            }
          >
            {job.assignees.length === 0 ? (
              <EmptyState>Nobody is assigned yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-border">
                {job.assignees.map((assignee) => (
                  <li key={assignee.userId} className="px-4 py-2.5 text-sm text-card-foreground sm:px-5">
                    {assignee.name}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <Dialog open={assigning} onOpenChange={setAssigning}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assigned employees</DialogTitle>
            <DialogDescription>Choose who works on {job.number}. Changes are recorded in the job's activity.</DialogDescription>
          </DialogHeader>
          {options.data ? (
            <AssigneePicker
              idPrefix="dialog-assignee"
              employees={options.data.employees}
              selected={chosen}
              onChange={setChosen}
            />
          ) : options.isError ? (
            <Notice tone="error">We couldn't load your team. Close this and try again.</Notice>
          ) : (
            <p className="text-sm text-muted-foreground">Loading your team…</p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssigning(false)}>
              Cancel
            </Button>
            <Button disabled={pending || !options.data} onClick={() => void saveAssignments()}>
              Save assignments
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
