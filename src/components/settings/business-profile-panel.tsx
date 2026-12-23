import { useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { toast } from "sonner";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
import { accessQuery, businessKey } from "@/lib/data/queries";
import { updateBusinessProfile } from "@/lib/data/repository";
import { businessProfileSchema, businessProfileValues, type SettingsData } from "@/lib/data/settings";

import { Detail, DetailList } from "./detail-list";
import { FormActions } from "./form-actions";
import { useSettingsForm } from "./use-settings-form";

/** The selected business's details. Only owners and office managers are offered Edit. */
export function BusinessProfilePanel({ settings }: { settings: SettingsData }) {
  const { business, canEditBusiness, isDemo } = settings;
  const queryClient = useQueryClient();
  const form = useSettingsForm({
    saved: businessProfileValues(business),
    schema: businessProfileSchema,
    save: (values) => updateBusinessProfile(business.id, values),
    onSaved: async () => {
      // The name also shows in the sidebar and the business picker.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: businessKey(business.id) }),
        queryClient.invalidateQueries({ queryKey: accessQuery.queryKey }),
      ]);
      toast.success("Business profile saved");
    },
  });
  const cityLine = [business.city, [business.state, business.postalCode].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");

  return (
    <Panel
      title="Business Profile"
      description="Shown to everyone in this business"
      action={
        canEditBusiness && !form.editing ? (
          <Button variant="outline" size="sm" onClick={form.edit}>
            <Pencil aria-hidden="true" />
            Edit<span className="sr-only"> business profile</span>
          </Button>
        ) : null
      }
    >
      {form.editing ? (
        <form onSubmit={form.submit} noValidate aria-label="Business profile" className="space-y-4 p-4 sm:p-5">
          {form.formError ? <Notice tone="error">{form.formError}</Notice> : null}
          <FormField id="business-name" label="Business name" autoComplete="organization" {...form.field("name")} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="business-phone" label="Business phone number" type="tel" autoComplete="off" {...form.field("phone")} />
            <FormField id="business-email" label="Business email address" type="email" autoComplete="off" {...form.field("email")} />
          </div>
          <FormField id="business-address" label="Business address" autoComplete="off" {...form.field("addressLine1")} />
          <FormField id="business-address2" label="Suite or unit" autoComplete="off" {...form.field("addressLine2")} />
          <div className="grid gap-4 sm:grid-cols-3">
            <FormField id="business-city" label="City" autoComplete="off" {...form.field("city")} />
            <FormField id="business-state" label="State" autoComplete="off" {...form.field("state")} />
            <FormField id="business-zip" label="ZIP code" autoComplete="off" {...form.field("postalCode")} />
          </div>
          <FormActions pending={form.pending} onCancel={form.cancel} />
        </form>
      ) : (
        <>
          <DetailList>
            <Detail label="Business name" value={business.name} />
            <Detail label="Business type" value={business.businessType} />
            <Detail label="Phone number" value={business.phone} />
            <Detail label="Email address" value={business.email} />
            <Detail label="Address" value={[business.addressLine1, business.addressLine2].filter(Boolean).join(", ")} />
            <Detail label="City, state, ZIP" value={cityLine} />
          </DetailList>
          {canEditBusiness ? null : (
            <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
              {isDemo
                ? "This is the fictional demonstration business, so its details can't be changed."
                : "Only owners and office managers can change business details."}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}
