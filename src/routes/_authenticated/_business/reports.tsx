import { createFileRoute } from "@tanstack/react-router";
import { BarChart3 } from "lucide-react";

import { PlaceholderPage } from "@/components/common/placeholder-page";

export const Route = createFileRoute("/_authenticated/_business/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Tholen Contractor Hub" },
      { name: "description", content: "Placeholder for job and team reports in Tholen Contractor Hub." },
      { property: "og:title", content: "Reports — Tholen Contractor Hub" },
      { property: "og:description", content: "Placeholder for job and team reports in Tholen Contractor Hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ReportsPage,
});

function ReportsPage() {
  return (
    <PlaceholderPage
      title="Reports"
      description="Summaries of jobs and team workload."
      icon={BarChart3}
      planned={[
        "Jobs completed over time",
        "Workload by employee",
        "Jobs by customer",
      ]}
    />
  );
}
