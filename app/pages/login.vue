<!-- app/pages/login.vue -->
<!-- Demo persona picker: one click per role. -->
<script setup lang="ts">
import { computed } from "vue"
import { useRoute, useRouter } from "vue-router"
import { ChevronRight } from "lucide-vue-next"
import { useSession } from "@/stores/session"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { DEMO_CLIENT_ID } from "@/data/seed"

const session = useSession()
const dbs = useDb()
const route = useRoute()
const router = useRouter()
const { t, L } = useI18n()

const next = computed(() => (typeof route.query.next === "string" ? route.query.next : null))
const demoClients = computed(() => [DEMO_CLIENT_ID, "cli-john-miller", "cli-lucas-moreau"].map((id) => dbs.db.clients.find((c) => c.id === id)).filter((c) => !!c))

function asStaff(id: string): void {
  session.loginStaff(id)
  router.push(next.value?.startsWith("/staff") ? next.value : "/staff")
}
function asClient(id: string): void {
  session.loginClient(id)
  const c = dbs.db.clients.find((x) => x.id === id)
  if (c) session.lang = c.lang
  router.push(next.value && !next.value.startsWith("/staff") ? next.value : "/account")
}
</script>

<template>
  <div class="mx-auto max-w-4xl px-4 py-10">
    <h1 class="text-2xl font-bold tracking-tight">{{ t("login.title") }}</h1>
    <p class="mt-1 text-sm text-muted-foreground">{{ t("login.subtitle") }}</p>

    <div class="mt-8 grid gap-8 md:grid-cols-2">
      <section>
        <h2 class="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t("login.staff") }}</h2>
        <div class="space-y-2">
          <button
            v-for="u in dbs.db.staff"
            :key="u.id"
            type="button"
            class="group flex w-full items-start gap-3 rounded-xl border bg-card p-4 text-left transition hover:border-primary hover:shadow-sm"
            @click="asStaff(u.id)"
          >
            <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-indigo text-sm font-bold text-brand-sun">{{ u.name.split(" ").map((p) => p[0]).join("") }}</span>
            <span class="min-w-0 flex-1">
              <span class="block font-semibold">{{ u.name }}</span>
              <span class="block text-xs font-medium text-primary">
                {{ t(`role.${u.role}`) }}<template v-if="u.baseId"> · {{ L(dbs.db.bases.find((b) => b.id === u.baseId)?.name) }}</template>
              </span>
              <span class="mt-1 block text-xs text-muted-foreground">{{ t(`perm.${u.role}`) }}</span>
            </span>
            <ChevronRight class="mt-2 size-4 text-muted-foreground group-hover:text-primary" />
          </button>
        </div>
      </section>
      <section>
        <h2 class="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t("login.clients") }}</h2>
        <div class="space-y-2">
          <button
            v-for="c in demoClients"
            :key="c.id"
            type="button"
            class="group flex w-full items-start gap-3 rounded-xl border bg-card p-4 text-left transition hover:border-primary hover:shadow-sm"
            @click="asClient(c.id)"
          >
            <span class="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-teal text-sm font-bold text-white">{{ c.firstName[0] }}{{ c.lastName[0] }}</span>
            <span class="min-w-0 flex-1">
              <span class="block font-semibold">{{ c.firstName }} {{ c.lastName }}</span>
              <span class="block text-xs text-muted-foreground">{{ c.email }} · {{ c.lang.toUpperCase() }}</span>
              <span class="mt-1 block text-xs text-muted-foreground">{{ t(`login.clientHint.${c.id}`) }}</span>
            </span>
            <ChevronRight class="mt-2 size-4 text-muted-foreground group-hover:text-primary" />
          </button>
          <p class="px-1 pt-2 text-xs text-muted-foreground">{{ t("perm.client") }}</p>
          <NuxtLink to="/book" class="block px-1 pt-2 text-sm font-medium text-primary">{{ t("login.guest") }} →</NuxtLink>
        </div>
      </section>
    </div>
  </div>
</template>
