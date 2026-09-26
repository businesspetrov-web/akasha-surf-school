<!-- app/layouts/staff.vue -->
<!-- Staff workspace: sidebar filtered by role, base switcher, persona + language in the top bar.
     Reception works on its own base; manager and instructors can switch. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { LogOut, Menu, Globe } from "lucide-vue-next"
import { STAFF_NAV } from "@/config/nav"
import { useSession } from "@/stores/session"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { cn } from "@/lib/utils"

const session = useSession()
const dbs = useDb()
const route = useRoute()
const router = useRouter()
const { t, L } = useI18n()
const mobileOpen = ref(false)
watch(() => route.path, () => (mobileOpen.value = false))

const items = computed(() => STAFF_NAV.filter((n) => session.role && n.roles.includes(session.role)))
const groups = computed(() =>
  (["day", "sales", "admin"] as const).map((g) => ({ g, items: items.value.filter((i) => i.group === g) })).filter((x) => x.items.length),
)
const baseLocked = computed(() => session.role === "reception")

function isActive(to: string): boolean {
  return to === "/staff" ? route.path === "/staff" : route.path === to || route.path.startsWith(`${to}/`)
}
function logout(): void {
  session.logout()
  router.push("/login")
}
</script>

<template>
  <div class="flex min-h-screen flex-col bg-background">
    <DemoBar />
    <div class="flex flex-1">
      <!-- sidebar -->
      <aside
        :class="
          cn(
            'fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-sidebar text-sidebar-foreground transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 print:hidden',
            mobileOpen ? 'translate-x-0' : '-translate-x-full',
          )
        "
      >
        <NuxtLink to="/staff" class="flex items-center gap-2 px-5 py-5 text-white">
          <AkashaLogo :size="34" with-text />
        </NuxtLink>
        <nav class="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
          <div v-for="grp in groups" :key="grp.g">
            <p class="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-sidebar-foreground/50">{{ t(`nav.group.${grp.g}`) }}</p>
            <NuxtLink
              v-for="n in grp.items"
              :key="n.to"
              :to="n.to"
              :class="cn('flex items-center gap-3 rounded-md px-2.5 py-2 text-sm font-medium transition-colors', isActive(n.to) ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground')"
            >
              <AppIcon :name="n.icon" class="size-4" />{{ t(n.label) }}
            </NuxtLink>
          </div>
        </nav>
        <div class="border-t border-sidebar-border p-3">
          <NuxtLink to="/" class="flex items-center gap-2 rounded-md px-2.5 py-2 text-sm hover:bg-sidebar-accent"><Globe class="size-4" />{{ t("nav.publicSite") }}</NuxtLink>
        </div>
      </aside>
      <div v-if="mobileOpen" class="fixed inset-0 z-40 bg-black/40 lg:hidden" @click="mobileOpen = false" />

      <div class="flex min-w-0 flex-1 flex-col">
        <header class="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/90 px-3 backdrop-blur sm:px-5 print:hidden">
          <button type="button" class="rounded-md p-2 lg:hidden" aria-label="Menu" @click="mobileOpen = true"><Menu class="size-5" /></button>
          <div class="inline-flex rounded-md border p-0.5 text-xs font-semibold">
            <button
              v-for="b in dbs.db.bases"
              :key="b.id"
              type="button"
              :disabled="baseLocked && session.baseId !== b.id"
              :class="cn('rounded px-2.5 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-40', session.baseId === b.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')"
              @click="session.baseId = b.id"
            >
              {{ L(b.name).split(" ")[0] }}
            </button>
          </div>
          <div class="ml-auto flex items-center gap-2">
            <LangSwitch />
            <div class="hidden text-right leading-tight sm:block">
              <p class="text-sm font-semibold">{{ session.staffUser?.name }}</p>
              <p class="text-[11px] text-muted-foreground">{{ t(`role.${session.role}`) }}</p>
            </div>
            <button type="button" class="rounded-md p-2 text-muted-foreground hover:bg-accent hover:text-foreground" :title="t('common.logout')" @click="logout"><LogOut class="size-4" /></button>
          </div>
        </header>
        <main class="mx-auto w-full max-w-7xl flex-1 p-3 sm:p-5">
          <slot />
        </main>
      </div>
    </div>
  </div>
</template>
