import { useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { toast } from "sonner";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { roleLabels } from "@/lib/data/access";
import { updateAccount } from "@/lib/data/repository";
import { accountSchema, accountValues, type AccountProfile } from "@/lib/data/settings";

import { ChangePasswordDialog } from "./change-password-dialog";
import { Detail, DetailList } from "./detail-list";
import { FormActions } from "./form-actions";
import { useSettingsForm } from "./use-settings-form";

/** The signed-in person's own details. Every role may edit these, and only these. */
export function AccountPanel({ account }: { account: AccountProfile }) {
  const queryClient = useQueryClient();
  const form = useSettingsForm({
    saved: accountValues(account),
    schema: accountSchema,
    save: updateAccount,
    onSaved: async () => {
      // The display name appears on jobs, notes and the team list.
      await queryClient.invalidateQueries();
      toast.success("Your details were saved");
    },
  });

  return (
    <Panel
      title="My Account"
      description="Your own details and password"
      action={
        form.editing ? null : (
          <Button variant="outline" size="sm" onClick={form.edit}>
            <Pencil aria-hidden="true" />
            Edit<span className="sr-only"> my account</span>
          </Button>
        )
      }
    >
      {form.editing ? (
        <form onSubmit={form.submit} noValidate aria-label="My account" className="space-y-4 p-4 sm:p-5">
          {form.formError ? <Notice tone="error">{form.formError}</Notice> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="account-first-name" label="First name" autoComplete="given-name" {...form.field("firstName")} />
            <FormField id="account-last-name" label="Last name" autoComplete="family-name" {...form.field("lastName")} />
          </div>
          <div>
            <FormField id="account-display-name" label="Display name" autoComplete="nickname" {...form.field("displayName")} />
            <p className="mt-1.5 text-xs text-muted-foreground">
              What your team sees on jobs and notes. Leave it empty to use your first and last name.
            </p>
          </div>
          <FormField id="account-phone" label="Phone number" type="tel" autoComplete="tel" {...form.field("phone")} />
          <div>
            <FormField id="account-email" label="Sign-in email" type="email" value={account.email} readOnly disabled />
            <p className="mt-1.5 text-xs text-muted-foreground">Your sign-in email can't be changed here.</p>
          </div>
          <FormActions pending={form.pending} onCancel={form.cancel} />
        </form>
      ) : (
        <>
          <DetailList>
            <Detail label="First name" value={account.firstName} />
            <Detail label="Last name" value={account.lastName} />
            <Detail label="Display name" value={account.displayName} />
            <Detail label="Phone number" value={account.phone} />
            <Detail label="Sign-in email" value={account.email} />
            <Detail label="Role" value={roleLabels[account.role]} />
          </DetailList>
          <div className="grid gap-3 border-t border-border px-4 py-3 sm:flex sm:items-center sm:justify-between sm:px-5">
            <p className="min-w-0 text-xs text-muted-foreground">Change the password you sign in with.</p>
            <ChangePasswordDialog />
          </div>
        </>
      )}
    </Panel>
  );
}
