import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { useState } from "react";
import { z } from "zod";

import { EmptyState } from "@/components/common/empty-state";
import { Notice } from "@/components/common/notice";
import { PageHeader } from "@/components/common/page-header";
import { Panel } from "@/components/common/panel";
import { RouteError, RouteNotFound } from "@/components/common/route-states";
import { MembershipStatusBadge } from "@/components/team/badges";
import { InvitationsPanel } from "@/components/team/invitations-panel";
import { InviteDialog } from "@/components/team/invite-dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { roleLabels } from "@/lib/data/access";
import { teamQuery } from "@/lib/data/queries";
import {
  filterTeam,
  ROLES,
  toRoleFilter,
  toTeamStatusFilter,
  type TeamRoleFilter,
  type TeamStatusFilter,
} from "@/lib/data/team";

const searchSchema = z.object({
  q: z.string().optional(),
  role: z.string().optional(),
  status: z.string().optional(),
});

export const Route = createFileRoute("/_authenticated/_business/team/")({
  head: () => ({
    meta: [
      { title: "Team — Tholen Contractor Hub" },
      { name: "description", content: "The people in your business, their roles and access, and invitations to join." },
      { property: "og:title", content: "Team — Tholen Contractor Hub" },
      { property: "og:description", content: "The people in your business, their roles and access, and invitations to join." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: searchSchema,
  loader: ({ context }) => context.queryClient.ensureQueryData(teamQuery(context.membership.businessId)),
  component: TeamPage,
  errorComponent: RouteError,
  notFoundComponent: RouteNotFound,
});

function TeamPage() {
  const { membership } = Route.useRouteContext();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const businessId = membership.businessId;
  const { data: team } = useSuspenseQuery(teamQuery(businessId));

  const query = search.q ?? "";
  const role = toRoleFilter(search.role);
  const status = toTeamStatusFilter(search.status);
  const shown = filterTeam(team.members, query, role, status);

  const [text, setText] = useState(query);
  const show = (change: { q?: string; role?: TeamRoleFilter; status?: TeamStatusFilter }) =>
    void navigate({
      to: ".",
      search: (previous) => {
        const next = {
          q: previous.q ?? "",
          role: toRoleFilter(previous.role),
          status: toTeamStatusFilter(previous.status),
          ...change,
        };
        return {
          ...(next.q ? { q: next.q } : {}),
          ...(next.role !== "all" ? { role: next.role } : {}),
          ...(next.status !== "active" ? { status: next.status } : {}),
        };
      },
      replace: true,
    });

  if (!team.canManage && !team.isDemo) {
    return (
      <>
        <PageHeader title="Team" description="The people in your business." />
        <Notice tone="info">Only owners and office managers can see and manage the team.</Notice>
      </>
    );
  }

  const alone = !team.isDemo && team.members.length <= 1;

  return (
    <>
      <PageHeader
        title="Team"
        description={
          team.isDemo
            ? "Fictional demonstration employees. They can't be changed."
            : "The people in your business, their roles and their access."
        }
        actions={team.canManage ? <InviteDialog businessId={businessId} viewerRole={team.viewerRole} /> : undefined}
      />

      <div className="space-y-5">
        {alone ? (
          <Panel>
            <div className="px-5 py-12 text-center">
              <h2 className="text-base font-semibold text-card-foreground">It's just you so far</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm text-muted-foreground">
                Invite your office staff and field crew. They appear here once they accept.
              </p>
            </div>
          </Panel>
        ) : (
          <div>
            <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_11rem]">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Search team"
                  placeholder="Search by name, email or phone"
                  className="pl-9"
                  value={text}
                  onChange={(event) => {
                    setText(event.target.value);
                    show({ q: event.target.value });
                  }}
                />
              </div>
              <Select value={role} onValueChange={(value) => show({ role: toRoleFilter(value) })}>
                <SelectTrigger aria-label="Filter by role" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All roles</SelectItem>
                  {ROLES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {roleLabels[item]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={(value) => show({ status: toTeamStatusFilter(value) })}>
                <SelectTrigger aria-label="Filter by status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                  <SelectItem value="all">Everyone</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Panel>
              {shown.length === 0 ? (
                <EmptyState>No team members match your search or filters.</EmptyState>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-4 sm:pl-5">Name</TableHead>
                      <TableHead className="hidden sm:table-cell">Role</TableHead>
                      <TableHead className="hidden text-right md:table-cell">Assigned jobs</TableHead>
                      <TableHead className="pr-4 text-right sm:pr-5">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((member) => (
                      <TableRow key={member.userId}>
                        <TableCell className="w-1/2 max-w-0 pl-4 sm:pl-5">
                          {team.isDemo ? (
                            <p className="truncate font-medium text-card-foreground">{member.name}</p>
                          ) : (
                            <Link
                              to="/team/$memberId"
                              params={{ memberId: member.userId }}
                              className="block truncate font-medium text-card-foreground hover:text-primary hover:underline"
                            >
                              {member.name}
                              {member.isYou ? " (you)" : ""}
                            </Link>
                          )}
                          <p className="truncate text-xs text-muted-foreground">{member.email || member.phone}</p>
                          <p className="truncate text-xs text-muted-foreground sm:hidden">{roleLabels[member.role]}</p>
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                          {roleLabels[member.role]}
                        </TableCell>
                        <TableCell className="hidden text-right text-muted-foreground md:table-cell">
                          {team.isDemo ? "—" : member.jobCount}
                        </TableCell>
                        <TableCell className="w-px pr-4 text-right sm:pr-5">
                          <MembershipStatusBadge status={member.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Panel>
          </div>
        )}

        {team.canManage ? (
          <InvitationsPanel
            businessId={businessId}
            viewerRole={team.viewerRole}
            emailReady={team.emailReady}
            invitations={team.invitations}
          />
        ) : null}
      </div>
    </>
  );
}
