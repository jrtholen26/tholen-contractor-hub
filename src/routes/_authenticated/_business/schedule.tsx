import { createFileRoute } from "@tanstack/react-router";
import { CalendarDays } from "lucide-react";

import { PlaceholderPage } from "@/components/common/placeholder-page";

export const Route = createFileRoute("/_authenticated/_business/schedule")({
  head: () => ({
    meta: [
      { title: "Schedule — Tholen Contractor Hub" },
      { name: "description", content: "Placeholder for the crew schedule and job calendar in Tholen Contractor Hub." },
      { property: "og:title", content: "Schedule — Tholen Contractor Hub" },
      { property: "og:description", content: "Placeholder for the crew schedule and job calendar in Tholen Contractor Hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SchedulePage,
});

function SchedulePage() {
  return (
    <PlaceholderPage
      title="Schedule"
      description="Calendar of jobs and crew assignments."
      icon={CalendarDays}
      planned={[
        "Day and week calendar of scheduled jobs",
        "Assigning employees to visits",
        "Spotting conflicts and open time",
      ]}
    />
  );
}
