import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/empty-state";
import { Notice } from "@/components/common/notice";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError } from "@/components/common/route-states";
import { JobStatusBadge } from "@/components/common/status-badge";
import { MembershipStatusBadge } from "@/components/team/badges";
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
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { roleLabels } from "@/lib/data/access";
import { businessKey, teamMemberQuery } from "@/lib/data/queries";
import { setMemberActive, setMemberRole } from "@/lib/data/repository";
import type { TeamWriteResult } from "@/lib/data/team";

export const Route = createFileRoute("/_authenticated/_business/team/$memberId")({
  head: () => ({
    meta: [
      { title: "Team member — Tholen Contractor Hub" },
      { name: "description", content: "A team member's contact details, role, access and assigned jobs." },
      { property: "og:title", content: "Team member — Tholen Contractor Hub" },
      { property: "og:description", content: "A team member's contact details, role, access and assigned jobs." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context, params }) =>
    context.queryClient.ensureQueryData(teamMemberQuery(context.membership.businessId, params.memberId)),
  component: MemberPage,
  errorComponent: RouteError,
  notFoundComponent: MemberNotFound,
});

function MemberNotFound() {
  return (
    <div className="rounded-lg border border-border bg-card px-6 py-12 text-center">
      <h2 className="text-base font-semibold text-foreground">Team member not found</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        This person isn't on your team, or you don't have permission to see them.
      </p>
      <Button asChild className="mt-5">
        <Link to="/team">Back to team</Link>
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

function MemberPage() {
  const { membership } = Route.useRouteContext();
  const { memberId } = Route.useParams();
  const businessId = membership.businessId;
  const queryClient = useQueryClient();
  const { data: member } = useSuspenseQuery(teamMemberQuery(businessId, memberId));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canChange = member.roleChoices.length > 0;
  const active = member.status === "active";

  const run = async (action: () => Promise<TeamWriteResult>, success: string) => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await action();
      if (result.ok) toast.success(success);
      else setError(result.message);
      await queryClient.invalidateQueries({ queryKey: businessKey(businessId) });
    } catch (problem) {
      console.error(problem);
      setError("We couldn't save this change. Please try again.");
    }
    setPending(false);
  };

  return (
    <>
      <Link to="/team" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" />
        Team
      </Link>
      <PageHeader title={member.name} description={member.isYou ? `${roleLabels[member.role]} · This is you` : roleLabels[member.role]} />

      {error ? (
        <Notice tone="error" className="mb-5">
          {error}
        </Notice>
      ) : null}
      {!active ? (
        <Notice tone="info" className="mb-5">
          This person's access is turned off. Their job assignments and history are kept.
        </Notice>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Panel title="Details" action={<MembershipStatusBadge status={member.status} />}>
            <dl className="grid gap-4 p-4 sm:grid-cols-2 sm:p-5">
              <Detail label="Email">
                {member.email ? (
                  <a href={`mailto:${member.email}`} className="text-primary hover:underline">
                    {member.email}
                  </a>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Phone">
                {member.phone ? (
                  <a href={`tel:${member.phone}`} className="text-primary hover:underline">
                    {member.phone}
                  </a>
                ) : (
                  "—"
                )}
              </Detail>
              <Detail label="Role">{roleLabels[member.role]}</Detail>
              <Detail label="Joined">{format(new Date(member.joinedAt), "MMM d, yyyy")}</Detail>
            </dl>
          </Panel>

          <Panel title="Assigned jobs" description={`${member.jobs.length} in total`}>
            {member.jobs.length === 0 ? (
              <EmptyState>No jobs assigned to this person.</EmptyState>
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
                  {member.jobs.map((job) => (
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

        <Panel title="Access" bodyClassName="space-y-4 p-4 sm:p-5">
          {canChange ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="member-role">Role</Label>
                <Select
                  value={member.role}
                  disabled={pending}
                  onValueChange={(value) => {
                    const role = member.roleChoices.find((item) => item === value);
                    if (role && role !== member.role) {
                      void run(() => setMemberRole(businessId, memberId, role), `Role changed to ${roleLabels[role]}`);
                    }
                  }}
                >
                  <SelectTrigger id="member-role" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {member.roleChoices.map((item) => (
                      <SelectItem key={item} value={item}>
                        {roleLabels[item]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="border-t border-border pt-4">
                <p className="text-sm text-muted-foreground">
                  {active
                    ? "Turning off access signs this person out of your business's records straight away. Nothing is deleted."
                    : "Turn access back on to let this person work in your business again."}
                </p>
                {active ? (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" className="mt-3 w-full" disabled={pending}>
                        Deactivate
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Deactivate {member.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          They lose access to your business immediately. Their job assignments and history stay, and
                          you can reactivate them later.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Keep active</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => void run(() => setMemberActive(businessId, memberId, false), "Access turned off")}
                        >
                          Deactivate
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                ) : (
                  <Button
                    variant="outline"
                    className="mt-3 w-full"
                    disabled={pending}
                    onClick={() => void run(() => setMemberActive(businessId, memberId, true), "Access turned back on")}
                  >
                    Reactivate
                  </Button>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {member.isYou
                ? "You can't change your own role or access. Ask another owner or office manager."
                : "Only an owner can change an owner's role or access."}
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}
