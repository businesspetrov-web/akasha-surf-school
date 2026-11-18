// app/config/nav.ts
// Staff navigation and the permission matrix. One predicate (canAccess) drives both the sidebar and
// the route guard, so a hidden page is also a blocked page.
import type { Role } from "@/types/domain"

export interface NavItem {
  to: string
  label: string // i18n key
  icon: string // lucide icon component name
  roles: Role[]
  group: "day" | "sales" | "admin"
}

export const STAFF_NAV: NavItem[] = [
  { to: "/staff", label: "nav.dashboard", icon: "LayoutDashboard", roles: ["manager", "reception", "instructor"], group: "day" },
  { to: "/staff/schedule", label: "nav.schedule", icon: "CalendarRange", roles: ["manager", "reception", "instructor"], group: "day" },
  { to: "/staff/bookings", label: "nav.bookings", icon: "ClipboardList", roles: ["manager", "reception"], group: "day" },
  { to: "/staff/clients", label: "nav.clients", icon: "Users", roles: ["manager", "reception", "instructor"], group: "day" },
  { to: "/staff/registrations", label: "nav.registrations", icon: "ClipboardPen", roles: ["manager", "reception"], group: "day" },
  { to: "/staff/stays", label: "nav.stays", icon: "Plane", roles: ["manager", "reception"], group: "day" },
  { to: "/staff/lesson-reports", label: "nav.lessonReports", icon: "ClipboardCheck", roles: ["manager", "reception", "instructor"], group: "day" },
  { to: "/staff/followups", label: "nav.followups", icon: "ListTodo", roles: ["manager", "reception"], group: "day" },
  { to: "/staff/rentals", label: "nav.rentals", icon: "Waves", roles: ["manager", "reception"], group: "day" },
  { to: "/staff/pos", label: "nav.pos", icon: "Coffee", roles: ["manager", "reception"], group: "sales" },
  { to: "/staff/umbrellas", label: "nav.umbrellas", icon: "Umbrella", roles: ["manager", "reception"], group: "sales" },
  { to: "/staff/coworking", label: "nav.coworking", icon: "Laptop", roles: ["manager", "reception"], group: "sales" },
  { to: "/staff/events", label: "nav.events", icon: "PartyPopper", roles: ["manager", "reception"], group: "sales" },
  { to: "/staff/cash", label: "nav.cash", icon: "Wallet", roles: ["manager", "reception"], group: "sales" },
  { to: "/staff/payments", label: "nav.payments", icon: "ReceiptText", roles: ["manager", "reception"], group: "sales" },
  { to: "/staff/reports", label: "nav.reports", icon: "ChartColumn", roles: ["manager"], group: "admin" },
  { to: "/staff/instructors", label: "nav.instructors", icon: "UserCog", roles: ["manager"], group: "admin" },
  { to: "/staff/inventory", label: "nav.inventory", icon: "Package", roles: ["manager", "reception"], group: "admin" },
  { to: "/staff/expenses", label: "nav.expenses", icon: "Receipt", roles: ["manager", "reception"], group: "admin" },
  { to: "/staff/notifications", label: "nav.notifications", icon: "Bell", roles: ["manager", "reception", "instructor"], group: "admin" },
  { to: "/staff/settings", label: "nav.settings", icon: "Settings", roles: ["manager"], group: "admin" },
]

export function canAccess(role: Role | null, path: string): boolean {
  if (!role || role === "client") return false
  // longest matching prefix wins (/staff/clients/123 → /staff/clients)
  const match = [...STAFF_NAV].sort((a, b) => b.to.length - a.to.length).find((n) => path === n.to || path.startsWith(`${n.to}/`))
  return match ? match.roles.includes(role) : false
}

// What each role may see, in plain words — shown on the login page and in the BRD.
export const PERMISSIONS: Record<Exclude<Role, "client">, string> = {
  manager: "perm.manager",
  reception: "perm.reception",
  instructor: "perm.instructor",
}
