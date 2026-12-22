import { describe, expect, it } from "vitest";

import { emptyJobForm, fieldStatusOptions, filterJobs, parseJobForm, scheduleFields } from "@/lib/data/jobs";
import type { Job } from "@/lib/data/types";

const CUSTOMER = "3f2b1c9e-8a44-4d0b-9b1a-2f6c7d8e9a10";
const job = (over: Partial<Job>): Job => ({
  id: "1",
  number: "J-1",
  title: "Water heater replacement",
  customer: "Hartwell Residence",
  status: "new",
  assignee: "Unassigned",
  scheduledFor: "",
  scheduledStart: null,
  ...over,
});

describe("job form rules", () => {
  it("requires a title and a customer", () => {
    const result = parseJobForm(emptyJobForm);
    expect(result).toEqual({
      ok: false,
      errors: { title: "Enter a job title.", customerId: "Choose a customer." },
    });
  });

  it("turns the local date and times into exact moments, and reads them back", () => {
    const result = parseJobForm({
      ...emptyJobForm,
      title: " Panel upgrade ",
      customerId: CUSTOMER,
      date: "2027-01-05",
      startTime: "08:00",
      endTime: "10:30",
    });
    if (!result.ok) throw new Error("expected a valid job");
    expect(result.input.title).toBe("Panel upgrade");
    expect(result.input.scheduledStart).toBe(new Date(2027, 0, 5, 8, 0).toISOString());
    expect(result.input.scheduledEnd).toBe(new Date(2027, 0, 5, 10, 30).toISOString());
    expect(scheduleFields(result.input.scheduledStart, result.input.scheduledEnd)).toEqual({
      date: "2027-01-05",
      startTime: "08:00",
      endTime: "10:30",
    });
  });

  it("an unscheduled job has no start or end; schedule mistakes are explained", () => {
    const base = { ...emptyJobForm, title: "Tune-up", customerId: CUSTOMER };
    const unscheduled = parseJobForm(base);
    expect(unscheduled.ok && unscheduled.input.scheduledStart).toBeNull();
    expect(parseJobForm({ ...base, startTime: "08:00" })).toMatchObject({ ok: false, errors: { date: "Choose a date for these times." } });
    expect(parseJobForm({ ...base, date: "2027-01-05" })).toMatchObject({ ok: false, errors: { startTime: "Enter a start time." } });
    expect(parseJobForm({ ...base, date: "2027-01-05", startTime: "10:00", endTime: "09:00" })).toMatchObject({
      ok: false,
      errors: { endTime: "The end must be after the start." },
    });
  });
});

describe("status moves open to field employees", () => {
  it("only between in progress, on hold and completed, starting from scheduled, in progress or on hold", () => {
    expect(fieldStatusOptions("scheduled")).toEqual(["in_progress", "on_hold", "completed"]);
    expect(fieldStatusOptions("in_progress")).toEqual(["on_hold", "completed"]);
    expect(fieldStatusOptions("on_hold")).toEqual(["in_progress", "completed"]);
    for (const status of ["new", "quoted", "completed", "cancelled"] as const) {
      expect(fieldStatusOptions(status)).toEqual([]);
    }
  });
});

describe("job search and filters", () => {
  const list = [
    job({ id: "1", number: "J-1", scheduledStart: new Date(2027, 0, 5, 8).toISOString(), status: "scheduled" }),
    job({ id: "2", number: "J-2", title: "Panel upgrade", customer: "Oakmont Dental", status: "in_progress", scheduledStart: new Date(2027, 0, 9, 23, 30).toISOString() }),
    job({ id: "3", number: "J-12", title: "Sump pump install", customer: "Tom Rasmussen" }),
  ];
  const ids = (filter: Partial<Parameters<typeof filterJobs>[1]>) =>
    filterJobs(list, { query: "", status: "all", from: "", to: "", ...filter }).map((item) => item.id);

  it("searches job number, title and customer", () => {
    expect(ids({ query: "j-12" })).toEqual(["3"]);
    expect(ids({ query: "PANEL" })).toEqual(["2"]);
    expect(ids({ query: "hartwell" })).toEqual(["1"]);
    expect(ids({ query: "nothing" })).toEqual([]);
  });

  it("filters by status and by scheduled date range, inclusive", () => {
    expect(ids({ status: "in_progress" })).toEqual(["2"]);
    expect(ids({ from: "2027-01-05", to: "2027-01-05" })).toEqual(["1"]);
    expect(ids({ from: "2027-01-06" })).toEqual(["2"]);
    expect(ids({ to: "2027-01-09" })).toEqual(["1", "2"]);
    expect(ids({ from: "2027-01-01", status: "scheduled", query: "water" })).toEqual(["1"]);
  });
});
