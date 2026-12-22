import { describe, expect, it } from "vitest";

import { addressLines, emptyJobForm, parseJobForm } from "@/lib/data/jobs";
import {
  ALL_EMPLOYEES,
  UNASSIGNED,
  dayAgenda,
  dayKey,
  filterByEmployee,
  jobsOn,
  timeRange,
  toDay,
  weekLabel,
  weekOf,
} from "@/lib/data/schedule";
import type { ScheduleJob } from "@/lib/data/types";

const at = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).toISOString();
const job = (id: string, over: Partial<ScheduleJob>): ScheduleJob => ({
  id,
  number: `J-${id}`,
  title: `Job ${id}`,
  customer: "Hartwell Residence",
  status: "scheduled",
  priority: "normal",
  start: null,
  end: null,
  assignees: [],
  location: "",
  ...over,
});
const dana = { userId: "dana", name: "Dana Whitfield" };
const sam = { userId: "sam", name: "Sam Ortega" };

describe("schedule dates", () => {
  it("a week runs Sunday to Saturday around the chosen day", () => {
    const week = weekOf(new Date(2027, 0, 5, 15, 30)); // Tuesday
    expect(week.days.map(dayKey)).toEqual([
      "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09",
    ]);
    expect(week.start).toEqual(new Date(2027, 0, 3));
    expect(week.end).toEqual(new Date(2027, 0, 10));
    expect(weekLabel(week.start)).toBe("Jan 3 – 9, 2027");
    expect(weekLabel(new Date(2026, 11, 27))).toBe("Dec 27, 2026 – Jan 2, 2027");
    expect(weekLabel(new Date(2027, 0, 31))).toBe("Jan 31 – Feb 6, 2027");
  });

  it("reads the day from the address and falls back to today for anything else", () => {
    const today = new Date(2027, 0, 5, 9, 0);
    expect(toDay("2027-02-14", today)).toEqual(new Date(2027, 1, 14));
    for (const bad of [undefined, "", "tomorrow", "2027-13-40", "2027-1-5"]) {
      expect(toDay(bad, today)).toEqual(new Date(2027, 0, 5));
    }
  });

  it("puts each job on the day it starts, earliest first, and leaves unscheduled jobs out", () => {
    const jobs = [
      job("late", { start: at(5, 14) }),
      job("early", { start: at(5, 8), end: at(5, 10, 30) }),
      job("midnight", { start: at(6, 0) }),
      job("last-minute", { start: at(5, 23, 59) }),
      job("undated", {}),
    ];
    expect(jobsOn(jobs, new Date(2027, 0, 5)).map((item) => item.id)).toEqual(["early", "late", "last-minute"]);
    expect(jobsOn(jobs, new Date(2027, 0, 6)).map((item) => item.id)).toEqual(["midnight"]);
    expect(jobsOn(jobs, new Date(2027, 0, 7))).toEqual([]);
  });

  it("shows a start and end, or only the start when there is no end time", () => {
    expect(timeRange(at(5, 8), at(5, 10, 30))).toBe("8:00 AM – 10:30 AM");
    expect(timeRange(at(5, 13), null)).toBe("1:00 PM");
    expect(timeRange(null, null)).toBe("Not scheduled");
  });
});

describe("employee filter", () => {
  const jobs = [
    job("1", { assignees: [dana] }),
    job("2", { assignees: [dana, sam] }),
    job("3", { assignees: [] }),
    job("4", { assignees: [sam] }),
  ];
  const ids = (employee: string) => filterByEmployee(jobs, employee).map((item) => item.id);

  it("all employees, one employee, and unassigned jobs", () => {
    expect(ids(ALL_EMPLOYEES)).toEqual(["1", "2", "3", "4"]);
    expect(ids("dana")).toEqual(["1", "2"]);
    expect(ids("sam")).toEqual(["2", "4"]);
    expect(ids(UNASSIGNED)).toEqual(["3"]);
    expect(ids("someone-else")).toEqual([]);
  });
});

describe("daily agenda gaps", () => {
  it("reports open time only between a known end and the next job", () => {
    const agenda = dayAgenda([
      job("a", { start: at(5, 8), end: at(5, 10, 30) }),
      job("b", { start: at(5, 12), end: at(5, 13) }),
      job("c", { start: at(5, 13, 15), end: at(5, 14) }), // 15 minutes: too short to report
      job("d", { start: at(5, 15) }), // no end time: nothing can be said about what follows
      job("e", { start: at(5, 18), end: at(5, 19) }),
    ]);
    expect(agenda.map((item) => (item.kind === "job" ? item.job.id : `gap ${item.minutes}`))).toEqual([
      "a", "gap 90", "b", "c", "gap 60", "d", "e",
    ]);
    expect(agenda[1]).toEqual({ kind: "gap", from: at(5, 10, 30), to: at(5, 12), minutes: 90 });
  });

  it("overlapping jobs leave no gap, and cancelled jobs take up no time", () => {
    const agenda = dayAgenda([
      job("long", { start: at(5, 8), end: at(5, 12) }),
      job("inside", { start: at(5, 9), end: at(5, 10) }),
      job("cancelled", { start: at(5, 12), end: at(5, 16), status: "cancelled" }),
      job("after", { start: at(5, 14), end: at(5, 15) }),
    ]);
    expect(agenda.map((item) => (item.kind === "job" ? item.job.id : `gap ${item.minutes}`))).toEqual([
      "long", "inside", "cancelled", "gap 120", "after",
    ]);
  });
});

describe("priority and service address on the job form", () => {
  const CUSTOMER = "3f2b1c9e-8a44-4d0b-9b1a-2f6c7d8e9a10";

  it("a new job starts at normal priority with no service address", () => {
    const result = parseJobForm({ ...emptyJobForm, title: "Tune-up", customerId: CUSTOMER });
    if (!result.ok) throw new Error("expected a valid job");
    expect(result.input.priority).toBe("normal");
    expect(addressLines(result.input)).toEqual([]);
  });

  it("keeps the chosen priority and a trimmed service address", () => {
    const result = parseJobForm({
      ...emptyJobForm,
      title: "Tune-up",
      customerId: CUSTOMER,
      priority: "urgent",
      addressLine1: " 412 Birch Lane ",
      addressLine2: "Unit 2",
      city: "Cedar Falls",
      state: "IA",
      postalCode: "50613",
    });
    if (!result.ok) throw new Error("expected a valid job");
    expect(result.input.priority).toBe("urgent");
    expect(addressLines(result.input)).toEqual(["412 Birch Lane", "Unit 2", "Cedar Falls, IA 50613"]);
  });

  it("refuses an overlong address line", () => {
    const result = parseJobForm({ ...emptyJobForm, title: "Tune-up", customerId: CUSTOMER, addressLine1: "x".repeat(201) });
    expect(result).toMatchObject({ ok: false, errors: { addressLine1: "Use 200 characters or fewer." } });
  });
});
