import { describe, expect, it } from "vitest";

import { fieldAgenda, fieldMoveLabel, fieldWindow, mapsUrl, telHref } from "@/lib/data/field";
import { emptyAddress, fieldStatusOptions } from "@/lib/data/jobs";
import type { ScheduleJob } from "@/lib/data/types";
import { isActiveFor, navFor } from "@/lib/navigation";

const at = (day: number, hour: number) => new Date(2027, 0, day, hour).toISOString();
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
const ids = (jobs: ScheduleJob[]) => jobs.map((item) => item.id);

describe("field employee home", () => {
  const now = new Date(2027, 0, 12, 10, 30);

  it("loads two weeks back to six weeks ahead, inside the schedule's 62-day limit", () => {
    const span = fieldWindow(now);
    expect(new Date(span.from)).toEqual(new Date(2026, 11, 29));
    expect(new Date(span.to)).toEqual(new Date(2027, 1, 24));
    expect(Date.parse(span.to) - Date.parse(span.from)).toBeLessThanOrEqual(62 * 86_400_000);
  });

  it("puts today's work first, in order, and separates older open work and what is coming", () => {
    const agenda = fieldAgenda(
      [
        job("tomorrow", { start: at(13, 9) }),
        job("afternoon", { start: at(12, 14) }),
        job("morning", { start: at(12, 8), status: "completed" }),
        job("late", { start: at(12, 9), status: "in_progress" }),
        job("old-open", { start: at(10, 9), status: "on_hold" }),
        job("old-done", { start: at(9, 9), status: "completed" }),
        job("later-cancelled", { start: at(15, 9), status: "cancelled" }),
      ],
      now,
    );
    expect(ids(agenda.today)).toEqual(["morning", "late", "afternoon"]);
    expect(ids(agenda.earlier)).toEqual(["old-open"]);
    expect(ids(agenda.upcoming)).toEqual(["tomorrow"]);
    // Next is the earliest job from today on that nobody has started yet.
    expect(agenda.nextId).toBe("afternoon");
  });

  it("names a later day's job as next once today is done, and nothing when all work is started", () => {
    expect(fieldAgenda([job("a", { start: at(12, 8), status: "completed" }), job("b", { start: at(14, 8) })], now).nextId).toBe("b");
    expect(fieldAgenda([job("a", { start: at(12, 8), status: "in_progress" })], now).nextId).toBeNull();
    // A job whose start time has passed but that is still only scheduled is still next.
    expect(fieldAgenda([job("a", { start: at(12, 8) })], now).nextId).toBe("a");
  });
});

describe("field employee job actions", () => {
  it("offers exactly the permitted status moves, in plain words", () => {
    const labels = (from: "scheduled" | "in_progress" | "on_hold" | "completed" | "new") =>
      fieldStatusOptions(from).map((to) => fieldMoveLabel(from, to));
    expect(labels("scheduled")).toEqual(["Start job", "Put on hold", "Complete job"]);
    expect(labels("in_progress")).toEqual(["Put on hold", "Complete job"]);
    expect(labels("on_hold")).toEqual(["Resume job", "Complete job"]);
    expect(labels("completed")).toEqual([]);
    expect(labels("new")).toEqual([]);
  });

  it("turns a phone number into a link the dialler understands", () => {
    expect(telHref("(555) 010-0111")).toBe("tel:5550100111");
    expect(telHref("+1 555 010 0111")).toBe("tel:+15550100111");
    expect(telHref("555-010-0111 ext. 12")).toBe("tel:5550100111");
    expect(telHref("")).toBeNull();
    expect(telHref("ask office")).toBeNull();
  });

  it("builds a maps link from the job's own address, or none without an address", () => {
    const address = { addressLine1: "12 Elm St", addressLine2: "Unit 4", city: "Spokane", state: "WA", postalCode: "99201" };
    const query = encodeURIComponent("12 Elm St, Unit 4, Spokane, WA 99201");
    expect(mapsUrl(address)).toBe(`https://www.google.com/maps/search/?api=1&query=${query}`);
    expect(mapsUrl(address, true)).toBe(`https://maps.apple.com/?q=${query}`);
    expect(mapsUrl(emptyAddress)).toBeNull();
  });
});

describe("navigation by role", () => {
  it("gives field employees only My jobs, Schedule and Expenses; managers keep every section", () => {
    expect(navFor("field_employee").map((item) => item.title)).toEqual(["My jobs", "Schedule", "Expenses"]);
    for (const role of ["owner", "office_manager"]) {
      expect(navFor(role).map((item) => item.title)).toEqual([
        "Dashboard", "Jobs", "Customers", "Team", "Schedule", "Reports", "Settings",
      ]);
    }
  });

  it("keeps My jobs highlighted while a field employee is on a job", () => {
    expect(isActiveFor("field_employee", "/jobs/abc", "/")).toBe(true);
    expect(isActiveFor("field_employee", "/schedule", "/")).toBe(false);
    expect(isActiveFor("owner", "/jobs/abc", "/")).toBe(false);
  });
});
