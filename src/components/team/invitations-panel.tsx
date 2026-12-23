import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/common/empty-state";
import { Notice } from "@/components/common/notice";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { roleLabels, type MembershipRole } from "@/lib/data/access";
import { teamQuery } from "@/lib/data/queries";
import { cancelInvitation, renewInvitation } from "@/lib/data/repository";
import { emailFailureMessages, type InviteResult, type TeamInvitation, type TeamWriteResult } from "@/lib/data/team";

import { InvitationStatusBadge } from "./badges";
import { recordDelivery, useUndelivered } from "./undelivered";

const day = (iso: string) => format(new Date(iso), "MMM d, yyyy");

function timing(invitation: TeamInvitation) {
  if (invitation.status === "pending") return `Expires ${day(invitation.expiresAt)}`;
  if (invitation.status === "expired") return `Expired ${day(invitation.expiresAt)}`;
  return `Invited ${day(invitation.createdAt)}`;
}

interface Props {
  businessId: string;
  viewerRole: MembershipRole;
  emailReady: boolean;
  invitations: TeamInvitation[];
}

export function InvitationsPanel({ businessId, viewerRole, emailReady, invitations }: Props) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Without email delivery nothing is re-sent: the invitation just gets a new expiry.
  const renewLabel = emailReady ? "Resend" : "Renew";

  const undelivered = useUndelivered(businessId);

  const run = async <Result extends InviteResult | TeamWriteResult>(
    invitation: TeamInvitation,
    action: () => Promise<Result>,
    done: (result: Extract<Result, { ok: true }>) => void,
  ) => {
    if (busy) return;
    setBusy(invitation.id);
    setError(null);
    try {
      const result = await action();
      if (result.ok) done(result as Extract<Result, { ok: true }>);
      else setError(result.message);
      await queryClient.invalidateQueries({ queryKey: teamQuery(businessId).queryKey });
    } catch (problem) {
      console.error(problem);
      setError("We couldn't update this invitation. Please try again.");
    }
    setBusy(null);
  };

  return (
    <Panel title="Invitations" description="People you've invited who haven't joined yet, and past invitations.">
      {!emailReady ? (
        <Notice tone="info" className="m-4 sm:m-5">
          Email delivery isn't set up yet. Invitations are saved, but no email is sent, so nobody can accept one yet.
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="error" className="m-4 sm:m-5">
          {error}
        </Notice>
      ) : null}
      {invitations.length === 0 ? (
        <EmptyState>No invitations yet.</EmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4 sm:pl-5">Email</TableHead>
              <TableHead className="hidden sm:table-cell">Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden md:table-cell">Details</TableHead>
              <TableHead className="pr-4 text-right sm:pr-5">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invitations.map((invitation) => {
              // Only an owner may manage an invitation that grants the owner role.
              const allowed = viewerRole === "owner" || invitation.role !== "owner";
              const open = invitation.status === "pending" || invitation.status === "expired";
              return (
                <TableRow key={invitation.id}>
                  <TableCell className="w-2/5 max-w-0 pl-4 sm:pl-5">
                    <p className="truncate font-medium text-card-foreground">{invitation.email}</p>
                    <p className="truncate text-xs text-muted-foreground sm:hidden">{roleLabels[invitation.role]}</p>
                    <p className="truncate text-xs text-muted-foreground md:hidden">{timing(invitation)}</p>
                    {open && undelivered[invitation.id] ? (
                      <p className="text-xs text-warning">Email not sent — use {renewLabel} to try again.</p>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                    {roleLabels[invitation.role]}
                  </TableCell>
                  <TableCell className="w-px">
                    <InvitationStatusBadge status={invitation.status} />
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">
                    {timing(invitation)} · by {invitation.invitedBy}
                  </TableCell>
                  <TableCell className="w-px whitespace-nowrap pr-4 text-right sm:pr-5">
                    {allowed && open ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy !== null}
                          aria-label={`${renewLabel} invitation to ${invitation.email}`}
                          onClick={() =>
                            void run(
                              invitation,
                              () => renewInvitation(businessId, invitation.id),
                              (result) => {
                                recordDelivery(queryClient, businessId, invitation.id, result.emailed ? null : result.reason);
                                if (result.emailed) toast.success(`Invitation emailed again to ${invitation.email}`);
                                else
                                  toast.warning("Invitation renewed, but not emailed", {
                                    description: emailFailureMessages[result.reason],
                                    duration: 12_000,
                                  });
                              },
                            )
                          }
                        >
                          {renewLabel}
                        </Button>
                        {invitation.status === "pending" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy !== null}
                            aria-label={`Cancel invitation to ${invitation.email}`}
                            onClick={() =>
                              void run(
                                invitation,
                                () => cancelInvitation(businessId, invitation.id),
                                () => {
                                  recordDelivery(queryClient, businessId, invitation.id, null);
                                  toast.success("Invitation cancelled");
                                },
                              )
                            }
                          >
                            Cancel
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
