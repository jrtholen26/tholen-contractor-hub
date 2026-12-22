import {
  BarChart3,
  Briefcase,
  CalendarDays,
  HardHat,
  LayoutDashboard,
  Settings,
  Users,
} from "lucide-react";

export const APP_NAME = "Tholen Contractor Hub";

export const navItems = [
  { title: "Dashboard", to: "/", icon: LayoutDashboard },
  { title: "Jobs", to: "/jobs", icon: Briefcase },
  { title: "Customers", to: "/customers", icon: Users },
  { title: "Employees", to: "/employees", icon: HardHat },
  { title: "Schedule", to: "/schedule", icon: CalendarDays },
  { title: "Reports", to: "/reports", icon: BarChart3 },
  { title: "Settings", to: "/settings", icon: Settings },
] as const;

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
