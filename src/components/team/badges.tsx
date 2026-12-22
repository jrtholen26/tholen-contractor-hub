import { Pill } from "@/components/common/status-badge";
import type { MembershipStatus } from "@/lib/data/access";
import type { InvitationStatus } from "@/lib/data/team";

const good = "border-success/40 bg-success/10 text-success";
const info = "border-primary/40 bg-primary/10 text-primary";
const muted = "border-border bg-muted text-muted-foreground";

const membership: Record<MembershipStatus, { label: string; className: string }> = {
  active: { label: "Active", className: good },
  invited: { label: "Invited", className: info },
  inactive: { label: "Inactive", className: muted },
};

export function MembershipStatusBadge({ status }: { status: MembershipStatus }) {
  const { label, className } = membership[status];
  return <Pill className={className}>{label}</Pill>;
}

const invitation: Record<InvitationStatus, { label: string; className: string }> = {
  pending: { label: "Pending", className: info },
  accepted: { label: "Accepted", className: good },
  expired: { label: "Expired", className: "border-warning/40 bg-warning/10 text-warning" },
  cancelled: { label: "Cancelled", className: muted },
};

export function InvitationStatusBadge({ status }: { status: InvitationStatus }) {
  const { label, className } = invitation[status];
  return <Pill className={className}>{label}</Pill>;
}
