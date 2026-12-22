import { useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import type { ReactNode } from "react";

import { Notice } from "@/components/common/notice";
import { DAYS_AHEAD, fieldAgenda, fieldWindow } from "@/lib/data/field";
import { scheduleQuery } from "@/lib/data/queries";
import type { ScheduleJob } from "@/lib/data/types";

import { FieldJobCard } from "./field-job-card";

function Section({ title, hint, children }: { title: string; hint?: string | undefined; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-7">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">{title}</h2>
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function JobList({ jobs, nextId, showDay = false }: { jobs: ScheduleJob[]; nextId: string | null; showDay?: boolean }) {
  return (
    <ul className="space-y-3">
      {jobs.map((job) => (
        <FieldJobCard key={job.id} job={job} isNext={job.id === nextId} showDay={showDay} />
      ))}
    </ul>
  );
}

const count = (jobs: ScheduleJob[]) => (jobs.length === 1 ? "1 job" : `${jobs.length} jobs`);

/** A field employee's home: today's assigned work first, then what is coming and what has no date. */
export function FieldHome({ businessId, firstName }: { businessId: string; firstName: string }) {
  const now = new Date();
  const span = fieldWindow(now);
  const { data } = useSuspenseQuery(scheduleQuery(businessId, span.from, span.to));
  const agenda = fieldAgenda(data.jobs, now);
  const nothing =
    agenda.today.length + agenda.earlier.length + agenda.upcoming.length + data.unscheduled.length === 0;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <header>
        <p className="text-sm text-muted-foreground">{format(now, "EEEE, MMMM d")}</p>
        <h1 className="mt-0.5 text-xl font-semibold tracking-tight text-foreground">
          {firstName ? `Your jobs, ${firstName}` : "Your jobs"}
        </h1>
      </header>

      {data.isDemo ? (
        <Notice tone="info" className="mt-5">
          This is the fictional demonstration business, so there are no assigned jobs to show here.
        </Notice>
      ) : null}

      <Section title="Today" hint={agenda.today.length > 0 ? count(agenda.today) : undefined}>
        {agenda.today.length > 0 ? (
          <JobList jobs={agenda.today} nextId={agenda.nextId} />
        ) : (
          <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
            {nothing ? "No jobs are assigned to you yet." : "Nothing is scheduled for you today."}
          </p>
        )}
      </Section>

      {agenda.earlier.length > 0 ? (
        <Section title="Earlier, still open" hint={count(agenda.earlier)}>
          <JobList jobs={agenda.earlier} nextId={null} showDay />
        </Section>
      ) : null}

      {agenda.upcoming.length > 0 ? (
        <Section title="Upcoming" hint={`Next ${DAYS_AHEAD / 7} weeks`}>
          <JobList jobs={agenda.upcoming} nextId={agenda.nextId} showDay />
        </Section>
      ) : null}

      {data.unscheduled.length > 0 ? (
        <Section title="No date yet" hint={count(data.unscheduled)}>
          <JobList jobs={data.unscheduled} nextId={null} />
        </Section>
      ) : null}

      <p className="mt-8 text-center">
        <Link
          to="/jobs"
          className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-primary hover:underline"
        >
          All my jobs, including finished ones
        </Link>
      </p>
    </div>
  );
}
