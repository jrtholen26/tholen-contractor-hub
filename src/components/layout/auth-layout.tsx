import { Briefcase, HardHat, Users } from "lucide-react";
import type { ReactNode } from "react";

import { Logo } from "@/components/common/logo";
import { APP_NAME } from "@/lib/navigation";

const points = [
  { icon: Briefcase, text: "Track every job from first call to completion." },
  { icon: Users, text: "Keep customer details and history in one place." },
  { icon: HardHat, text: "See where your crew is and what's next." },
];

/** Layout for sign-in, account and onboarding screens: brand panel beside a centered form. */
export function AuthLayout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="hidden flex-col justify-between border-r border-border bg-card p-10 lg:flex">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-sm font-semibold text-card-foreground">{APP_NAME}</span>
        </div>
        <div>
          <h2 className="max-w-sm text-2xl font-semibold tracking-tight text-card-foreground">
            Run your contracting business from one place.
          </h2>
          <ul className="mt-6 space-y-4">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-sm text-muted-foreground">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-background">
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                </span>
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-muted-foreground">For contracting and field service teams.</p>
      </aside>
      <main className="flex items-center justify-center px-4 py-10 sm:px-6">
        <div className={wide ? "w-full max-w-lg" : "w-full max-w-sm"}>
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <Logo />
            <span className="text-sm font-semibold text-foreground">{APP_NAME}</span>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
