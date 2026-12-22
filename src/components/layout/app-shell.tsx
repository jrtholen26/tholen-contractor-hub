import { useSuspenseQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { SidebarProvider } from "@/components/ui/sidebar";
import { workspaceQuery } from "@/lib/data/queries";

import { AppHeader } from "./app-header";
import { AppSidebar } from "./app-sidebar";

/** Main application layout: sidebar (a drawer on phones), header and content container. */
export function AppShell({ children }: { children: ReactNode }) {
  const { data: workspace } = useSuspenseQuery(workspaceQuery);

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar business={workspace.business} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader user={workspace.user} />
          <main className="flex-1">
            <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
