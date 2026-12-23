import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CalendarClock, Loader2, Mail, MapPin, Navigation, Phone, Receipt, User } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";

import { Notice } from "@/components/common/notice";
import { ExpenseSheet } from "@/components/expenses/expense-sheet";
import { MyExpenses } from "@/components/expenses/my-expenses";
import { JobPriorityBadge, JobStatusBadge } from "@/components/common/status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { fieldMoveLabel, mapsUrl, telHref } from "@/lib/data/field";
import { addressLines, fieldStatusOptions, jobStatusLabels, noteSchema, type JobWriteResult } from "@/lib/data/jobs";
import { businessKey, jobQuery, myExpensesQuery, workspaceQuery } from "@/lib/data/queries";
import { addJobNote, setJobStatus } from "@/lib/data/repository";
import type { JobStatus } from "@/lib/data/types";
import { cn } from "@/lib/utils";

function Card({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn("rounded-lg border border-border bg-card shadow-panel", className)}>
      <h2 className="border-b border-border px-4 py-3 text-sm font-semibold text-card-foreground">{title}</h2>
      {children}
    </section>
  );
}

/** A row of key information with an icon: tall enough to tap when it is a link. */
function InfoRow({ icon: Icon, label, children }: { icon: typeof Phone; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 px-4 py-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="mt-0.5 break-words text-base text-card-foreground">{children}</div>
      </div>
    </div>
  );
}

const bigAction =
  "inline-flex h-12 items-center justify-center gap-2 rounded-md px-4 text-base font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring";

/** The job screen for a field employee on site: who, where, when, then status and notes. */
export function FieldJobView({ businessId, jobId }: { businessId: string; jobId: string }) {
  const queryClient = useQueryClient();
  const { data: workspace } = useSuspenseQuery(workspaceQuery(businessId));
  const { data: job } = useSuspenseQuery(jobQuery(businessId, jobId));

  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<JobStatus | null>(null);
  const { data: myExpenses } = useSuspenseQuery(myExpensesQuery(businessId));
  const hasExpenses = myExpenses.expenses.some((expense) => expense.jobId === jobId);
  const [addingExpense, setAddingExpense] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  // Apple phones open Apple Maps; known only in the browser, so decided after the first render.
  const [apple, setApple] = useState(false);
  useEffect(() => setApple(/iPhone|iPad|iPod/.test(navigator.userAgent)), []);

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

  const confirmStatus = () => {
    const status = confirming;
    setConfirming(null);
    if (!status) return;
    void run(
      () => setJobStatus(businessId, jobId, status),
      "We couldn't change the status. Please try again.",
      `Status changed to ${jobStatusLabels[status]}`,
    );
  };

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

  const moves = fieldStatusOptions(job.status);
  const address = addressLines(job.address);
  const directions = mapsUrl(job.address, apple);
  const phone = job.customer?.phone ?? "";
  const call = telHref(phone);
  // Notes arrive newest first; on site they read best in the order they were written.
  const notes = [...job.notes].reverse();

  return (
    <div className="mx-auto w-full max-w-2xl">
      <Link
        to="/"
        className="-ml-1 mb-2 inline-flex min-h-11 items-center gap-1.5 px-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        My jobs
      </Link>

      <header>
        <p className="text-sm text-muted-foreground">Job {job.number}</p>
        <h1 className="mt-0.5 break-words text-xl font-semibold tracking-tight text-foreground">{job.title}</h1>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <JobStatusBadge status={job.status} />
          <JobPriorityBadge priority={job.priority} />
        </div>
      </header>

      {error ? (
        <Notice tone="error" className="mt-4">
          {error}
        </Notice>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-3">
        {call ? (
          <a href={call} className={cn(bigAction, "bg-primary text-primary-foreground hover:bg-primary/90")}>
            <Phone className="size-5" aria-hidden="true" />
            Call customer
          </a>
        ) : (
          <span aria-disabled="true" className={cn(bigAction, "border border-border text-muted-foreground")}>
            <Phone className="size-5" aria-hidden="true" />
            No phone
          </span>
        )}
        {directions ? (
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(bigAction, "border border-border bg-secondary text-foreground hover:bg-secondary/70")}
          >
            <Navigation className="size-5" aria-hidden="true" />
            Directions
          </a>
        ) : (
          <span aria-disabled="true" className={cn(bigAction, "border border-border text-muted-foreground")}>
            <Navigation className="size-5" aria-hidden="true" />
            No address
          </span>
        )}
      </div>

      {workspace.isDemo ? null : (
        <Button
          variant="outline"
          className="mt-3 h-12 w-full border-border bg-secondary text-base text-foreground hover:bg-secondary/70"
          onClick={() => setAddingExpense(true)}
        >
          <Receipt className="size-5" aria-hidden="true" />
          Add expense
        </Button>
      )}

      <div className="mt-4 space-y-4">
        <Card title="Visit">
          <div className="divide-y divide-border">
            <InfoRow icon={CalendarClock} label="Scheduled">
              {job.scheduledFor}
            </InfoRow>
            <InfoRow icon={MapPin} label="Service address">
              {directions ? (
                <a
                  href={directions}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${address.join(", ")} in maps`}
                  className="block font-medium text-primary hover:underline"
                >
                  {address.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </a>
              ) : (
                <span className="text-muted-foreground">No service address on this job.</span>
              )}
            </InfoRow>
            <InfoRow icon={User} label="Customer">
              {job.customer ? (
                <>
                  <span className="block font-medium">{job.customer.label}</span>
                  {job.customer.contact ? (
                    <span className="block text-sm text-muted-foreground">Contact: {job.customer.contact}</span>
                  ) : null}
                </>
              ) : (
                <span className="text-muted-foreground">No customer details available.</span>
              )}
            </InfoRow>
            {phone ? (
              <InfoRow icon={Phone} label="Phone">
                {call ? (
                  <a href={call} className="inline-flex min-h-8 items-center font-medium text-primary hover:underline">
                    {phone}
                  </a>
                ) : (
                  phone
                )}
              </InfoRow>
            ) : null}
            {job.customer?.email ? (
              <InfoRow icon={Mail} label="Email">
                <a
                  href={`mailto:${job.customer.email}`}
                  className="inline-flex min-h-8 items-center break-all font-medium text-primary hover:underline"
                >
                  {job.customer.email}
                </a>
              </InfoRow>
            ) : null}
          </div>
        </Card>

        <Card title="Status">
          <div className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
              Current status
              <JobStatusBadge status={job.status} />
            </div>
            {workspace.isDemo ? (
              <p className="text-sm text-muted-foreground">Demonstration jobs are fictional and can't be changed.</p>
            ) : moves.length > 0 ? (
              <div className="grid gap-2.5">
                {moves.map((status, index) => (
                  <Button
                    key={status}
                    variant={index === 0 ? "default" : "outline"}
                    disabled={pending}
                    className="h-12 text-base"
                    onClick={() => setConfirming(status)}
                  >
                    {fieldMoveLabel(job.status, status)}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Only an owner or office manager can change the status of a job that is{" "}
                {jobStatusLabels[job.status].toLowerCase()}.
              </p>
            )}
          </div>
        </Card>

        {hasExpenses ? (
          <Card title="My expenses on this job">
            <div className="p-3">
              <MyExpenses businessId={businessId} jobId={jobId} />
            </div>
          </Card>
        ) : null}

        <Card title="Description">
          <p className="whitespace-pre-wrap break-words p-4 text-base text-card-foreground">
            {job.description || <span className="text-muted-foreground">No description.</span>}
          </p>
        </Card>

        <Card title="Assigned to">
          {job.assignees.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">Nobody is assigned yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {job.assignees.map((assignee) => (
                <li key={assignee.userId} className="px-4 py-3 text-base text-card-foreground">
                  {assignee.name}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Notes">
          {notes.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No notes yet.</p>
          ) : (
            <ol className="divide-y divide-border">
              {notes.map((item) => (
                <li key={item.id} data-testid="job-note" className="px-4 py-3">
                  <p className="whitespace-pre-wrap break-words text-base text-card-foreground">{item.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.author} · {item.createdAt}
                  </p>
                </li>
              ))}
            </ol>
          )}
          {workspace.isDemo ? null : (
            <form onSubmit={submitNote} noValidate className="space-y-2.5 border-t border-border p-4">
              <Label htmlFor="field-note">Add a note</Label>
              <Textarea
                id="field-note"
                rows={4}
                value={note}
                placeholder="What happened on site? Visible to your team only."
                className="min-h-28 text-base md:text-base"
                onChange={(event) => {
                  setNote(event.target.value);
                  setNoteError(null);
                }}
                aria-invalid={noteError ? true : undefined}
                aria-describedby={noteError ? "field-note-error" : undefined}
              />
              {noteError ? (
                <p id="field-note-error" role="alert" className="text-sm text-destructive">
                  {noteError}
                </p>
              ) : null}
              <Button type="submit" disabled={pending} className="h-12 w-full text-base">
                {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                Add note
              </Button>
            </form>
          )}
        </Card>

        <Card title="Activity">
          {job.activity.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No activity yet.</p>
          ) : (
            <ol className="divide-y divide-border">
              {job.activity.map((item) => (
                <li key={item.id} className="flex gap-3 px-4 py-3">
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
        </Card>
      </div>

      {addingExpense ? (
        <ExpenseSheet
          businessId={businessId}
          job={{ id: jobId, number: job.number, title: job.title }}
          onClose={() => setAddingExpense(false)}
        />
      ) : null}

      <AlertDialog open={confirming !== null} onOpenChange={(open) => (open ? undefined : setConfirming(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming ? `${fieldMoveLabel(job.status, confirming)}?` : "Change status?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming
                ? `${job.number} will change from ${jobStatusLabels[job.status]} to ${jobStatusLabels[confirming]}.`
                : null}
              {confirming === "completed"
                ? " After that, only an owner or office manager can reopen it."
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
            <AlertDialogAction className="h-11" onClick={confirmStatus}>
              {confirming ? fieldMoveLabel(job.status, confirming) : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
