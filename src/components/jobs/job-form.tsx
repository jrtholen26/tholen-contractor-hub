import { Link } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { FormField } from "@/components/common/form-field";
import { Notice } from "@/components/common/notice";
import { Panel } from "@/components/common/panel";
import { Button } from "@/components/ui/button";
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
  JOB_PRIORITIES,
  JOB_STATUSES,
  isJobPriority,
  isJobStatus,
  jobPriorityLabels,
  jobStatusLabels,
  parseJobForm,
  type JobFormValues,
  type JobInput,
} from "@/lib/data/jobs";
import type { JobOptions } from "@/lib/data/types";

import { AssigneePicker } from "./assignee-picker";

interface JobFormProps {
  initial: JobFormValues;
  options: JobOptions;
  /** The job's existing customer stays selectable even after being deactivated. */
  currentCustomerId?: string;
  submitLabel: string;
  cancel: ReactNode;
  /** Saves the validated job; returns a message to show when saving failed. */
  onSubmit: (input: JobInput) => Promise<string | null>;
}

/** Create and edit form for a job, limited to fields the jobs table has. */
export function JobForm({ initial, options, currentCustomerId, submitLabel, cancel, onSubmit }: JobFormProps) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const customers = options.customers.filter((customer) => customer.isActive || customer.id === currentCustomerId);

  const update = <K extends keyof JobFormValues>(key: K, value: JobFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors(({ [key]: _cleared, ...rest }) => rest);
  };
  const field = (
    key: "title" | "date" | "startTime" | "endTime" | "addressLine1" | "addressLine2" | "city" | "state" | "postalCode",
  ) => ({
    value: values[key],
    onChange: (event: { target: { value: string } }) => update(key, event.target.value),
    error: errors[key],
  });

  const chosenCustomer = options.customers.find((customer) => customer.id === values.customerId);
  const customerHasAddress = chosenCustomer ? Object.values(chosenCustomer.address).some(Boolean) : false;
  /** Copies the customer's address onto the job once; the job keeps its own copy from then on. */
  const useCustomerAddress = () => {
    if (!chosenCustomer) return;
    setValues((current) => ({ ...current, ...chosenCustomer.address }));
    setErrors(({ addressLine1: _a, addressLine2: _b, city: _c, state: _d, postalCode: _e, ...rest }) => rest);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setFormError(null);
    const parsed = parseJobForm(values);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      setFormError("Check the highlighted fields and try again.");
      return;
    }
    setErrors({});
    setPending(true);
    try {
      const message = await onSubmit(parsed.input);
      if (message) setFormError(message);
    } catch (error) {
      console.error(error);
      setFormError("We couldn't save this job. Please try again.");
    }
    setPending(false);
  };

  if (customers.length === 0) {
    return (
      <div className="max-w-3xl space-y-4">
        <Notice tone="info">
          A job needs an active customer. Add a customer first, then come back to create the job.
        </Notice>
        <div className="flex gap-2">
          <Button asChild>
            <Link to="/customers/new">Add a customer</Link>
          </Button>
          <Button asChild variant="outline">
            {cancel}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="max-w-3xl space-y-5">
      {formError ? <Notice tone="error">{formError}</Notice> : null}
      <Panel title="Job" bodyClassName="space-y-4 p-4 sm:p-5">
        <FormField id="title" label="Job title" autoComplete="off" {...field("title")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="customerId">Customer</Label>
            <Select value={values.customerId} onValueChange={(value) => update("customerId", value)}>
              <SelectTrigger
                id="customerId"
                className={errors["customerId"] ? "w-full border-destructive" : "w-full"}
                aria-invalid={errors["customerId"] ? true : undefined}
              >
                <SelectValue placeholder="Choose a customer" />
              </SelectTrigger>
              <SelectContent>
                {customers.map((customer) => (
                  <SelectItem key={customer.id} value={customer.id}>
                    {customer.isActive ? customer.label : `${customer.label} (inactive)`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors["customerId"] ? <p className="text-xs text-destructive">{errors["customerId"]}</p> : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="status">Status</Label>
            <Select
              value={values.status}
              onValueChange={(value) => {
                if (isJobStatus(value)) update("status", value);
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
          <div className="space-y-1.5">
            <Label htmlFor="priority">Priority</Label>
            <Select
              value={values.priority}
              onValueChange={(value) => {
                if (isJobPriority(value)) update("priority", value);
              }}
            >
              <SelectTrigger id="priority" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {JOB_PRIORITIES.map((priority) => (
                  <SelectItem key={priority} value={priority}>
                    {jobPriorityLabels[priority]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            name="description"
            rows={4}
            value={values.description}
            onChange={(event) => update("description", event.target.value)}
            aria-invalid={errors["description"] ? true : undefined}
          />
          {errors["description"] ? <p className="text-xs text-destructive">{errors["description"]}</p> : null}
        </div>
      </Panel>

      <Panel title="Schedule" description="Leave empty for a job that isn't scheduled yet" bodyClassName="p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField id="date" label="Date" type="date" {...field("date")} />
          <FormField id="startTime" label="Start time" type="time" {...field("startTime")} />
          <FormField id="endTime" label="End time (optional)" type="time" {...field("endTime")} />
        </div>
      </Panel>

      <Panel
        title="Service address"
        description="Where the work happens, saved with this job"
        action={
          <Button type="button" variant="outline" size="sm" disabled={!customerHasAddress} onClick={useCustomerAddress}>
            Use customer's address
          </Button>
        }
        bodyClassName="space-y-4 p-4 sm:p-5"
      >
        {chosenCustomer && !customerHasAddress ? (
          <p className="text-xs text-muted-foreground">This customer has no address on file.</p>
        ) : null}
        <FormField id="addressLine1" label="Street address" autoComplete="off" {...field("addressLine1")} />
        <FormField id="addressLine2" label="Suite or unit" autoComplete="off" {...field("addressLine2")} />
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField id="city" label="City" autoComplete="off" {...field("city")} />
          <FormField id="state" label="State" autoComplete="off" {...field("state")} />
          <FormField id="postalCode" label="ZIP code" autoComplete="off" {...field("postalCode")} />
        </div>
      </Panel>

      <Panel title="Assigned employees" description="Choose any number of active team members" bodyClassName="p-4 sm:p-5">
        <AssigneePicker
          idPrefix="form-assignee"
          employees={options.employees}
          selected={values.assigneeIds}
          onChange={(selected) => update("assigneeIds", selected)}
        />
      </Panel>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button asChild variant="outline" type="button">
          {cancel}
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Shown in place of the form to people who may not create or edit jobs. */
export function JobReadOnlyNotice({ isDemo }: { isDemo: boolean }) {
  return (
    <div className="max-w-3xl space-y-4">
      <Notice tone="info">
        {isDemo
          ? "Demonstration jobs are fictional and can't be changed."
          : "Only owners and office managers can create or edit jobs."}
      </Notice>
      <Button asChild variant="outline">
        <Link to="/jobs">Back to jobs</Link>
      </Button>
    </div>
  );
}
