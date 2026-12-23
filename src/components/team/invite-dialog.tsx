import { useQueryClient } from "@tanstack/react-query";
import { Loader2, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fieldErrors } from "@/lib/auth/schemas";
import { roleLabels, type MembershipRole } from "@/lib/data/access";
import { teamQuery } from "@/lib/data/queries";
import { invitePerson } from "@/lib/data/repository";
import { emailFailureMessages, grantableRoles, INVITATION_DAYS, inviteSchema } from "@/lib/data/team";

import { recordDelivery } from "./undelivered";

export function InviteDialog({ businessId, viewerRole }: { businessId: string; viewerRole: MembershipRole }) {
  const queryClient = useQueryClient();
  const roles = grantableRoles(viewerRole);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MembershipRole>("field_employee");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const change = (next: boolean) => {
    setOpen(next);
    if (next) return;
    setEmail("");
    setRole("field_employee");
    setErrors({});
    setFormError(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = inviteSchema.safeParse({ email, role });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setPending(true);
    try {
      const result = await invitePerson(businessId, parsed.data);
      if (!result.ok) {
        setFormError(result.message);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: teamQuery(businessId).queryKey });
      recordDelivery(queryClient, businessId, result.invitationId, result.emailed ? null : result.reason);
      if (result.emailed) toast.success(`Invitation emailed to ${parsed.data.email}`);
      else toast.warning("Invitation saved, but not emailed", { description: emailFailureMessages[result.reason], duration: 12_000 });
      change(false);
    } catch (problem) {
      console.error(problem);
      setFormError("We couldn't save this invitation. Please try again.");
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus aria-hidden="true" />
          Invite
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite someone to your team</DialogTitle>
          <DialogDescription>
            They join only after signing in with this email address and accepting. Invitations expire after{" "}
            {INVITATION_DAYS} days.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="space-y-4">
          {formError ? <Notice tone="error">{formError}</Notice> : null}
          <FormField
            id="invite-email"
            label="Email address"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              setErrors({});
            }}
            error={errors["email"]}
          />
          <div className="space-y-1.5">
            <Label htmlFor="invite-role">Role</Label>
            <Select value={role} onValueChange={(value) => setRole(roles.find((item) => item === value) ?? "field_employee")}>
              <SelectTrigger id="invite-role" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((item) => (
                  <SelectItem key={item} value={item}>
                    {roleLabels[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => change(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {pending ? "Sending…" : "Invite"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
