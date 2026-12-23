import {
  BarChart3,
  Briefcase,
  CalendarDays,
  ClipboardList,
  HardHat,
  LayoutDashboard,
  Receipt,
  Settings,
  Users,
} from "lucide-react";

export const APP_NAME = "Tholen Contractor Hub";

export const navItems = [
  { title: "Dashboard", to: "/", icon: LayoutDashboard },
  { title: "Jobs", to: "/jobs", icon: Briefcase },
  { title: "Customers", to: "/customers", icon: Users },
  { title: "Team", to: "/team", icon: HardHat },
  { title: "Schedule", to: "/schedule", icon: CalendarDays },
  { title: "Reports", to: "/reports", icon: BarChart3 },
  { title: "Settings", to: "/settings", icon: Settings },
] as const;

/** What a field employee gets instead: their own work first, and no management screens. */
export const fieldNavItems = [
  { title: "My jobs", to: "/", icon: ClipboardList },
  { title: "Schedule", to: "/schedule", icon: CalendarDays },
  { title: "Expenses", to: "/expenses", icon: Receipt },
] as const;

export const navFor = (role: string) => (role === "field_employee" ? fieldNavItems : navItems);

/** The section a page belongs to. A field employee's job pages belong to "My jobs". */
export function isActiveFor(role: string, pathname: string, to: string) {
  if (role === "field_employee" && to === "/") return pathname === "/" || isActivePath(pathname, "/jobs");
  return isActivePath(pathname, to);
}

export function isActivePath(pathname: string, to: string) {
  return to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`);
}

export function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
