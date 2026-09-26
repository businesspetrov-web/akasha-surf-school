// app/middleware/auth.global.ts
// /staff/** needs a staff persona allowed by the nav matrix; /account/** needs a client.
import { canAccess } from "@/config/nav"
import { useSession } from "@/stores/session"

export default defineNuxtRouteMiddleware((to) => {
  const session = useSession()
  if (to.path.startsWith("/staff")) {
    if (!session.isStaff) return navigateTo({ path: "/login", query: { next: to.fullPath } })
    if (!canAccess(session.role, to.path)) return navigateTo("/staff")
  }
  if (to.path.startsWith("/account") && !session.isClient) {
    return navigateTo({ path: "/login", query: { next: to.fullPath, as: "client" } })
  }
})
