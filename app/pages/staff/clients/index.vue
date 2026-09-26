<!-- app/pages/staff/clients/index.vue -->
<!-- Client search (name / phone / e-mail) with level badges, no-show counter, due balance (not for
     instructors), child marker and waiver status; "New client" for reception / manager. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { useRouter } from "vue-router"
import { Baby, FileWarning, Search, UserPlus, Users } from "lucide-vue-next"
import type { Client } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { hasWaiver, searchClients } from "@/lib/domain/clients"
import { seesMoney } from "@/lib/domain/schedule"
import { money, today } from "@/lib/domain/core"
import { ageOn } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import PageHeader from "@/components/app/PageHeader.vue"
import EmptyState from "@/components/app/EmptyState.vue"
import StaffClientFormDialog from "@/components/staff/clients/StaffClientFormDialog.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const me = useSession()
const router = useRouter()
const { t, L, eur } = useI18n()

const q = ref("")
type Chip = "all" | "debt" | "children" | "noShows" | "noWaiver"
const chip = ref<Chip>("all")
const limit = ref(60)
const money$ = computed(() => seesMoney(me.role))
const CHIPS = computed<Chip[]>(() => (money$.value ? ["all", "debt", "children", "noShows", "noWaiver"] : ["all", "children", "noShows", "noWaiver"]))

// unpaid per client in one pass over the tab
const dueMap = computed(() => {
  const m = new Map<string, { due: number; old: number }>()
  const d = today(dbs.db)
  for (const e of dbs.db.tab) {
    if (!e.clientId || e.paymentId) continue
    const x = m.get(e.clientId) ?? { due: 0, old: 0 }
    x.due += e.amount
    if (e.date < d) x.old += e.amount
    m.set(e.clientId, x)
  }
  return m
})
const due = (id: string): number => money(dueMap.value.get(id)?.due ?? 0)
const oldDue = (id: string): number => money(dueMap.value.get(id)?.old ?? 0)

const list = computed(() => {
  const found = searchClients(dbs.db, q.value)
  return found
    .filter((c) => {
      if (chip.value === "debt") return due(c.id) > 0
      if (chip.value === "children") return !!c.parentId
      if (chip.value === "noShows") return c.noShows > 0
      if (chip.value === "noWaiver") return !hasWaiver(dbs.db, c.id)
      return true
    })
    .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "bg"))
})
const shown = computed(() => list.value.slice(0, limit.value))

const parentName = (c: Client): string => {
  const p = c.parentId ? dbs.db.clients.find((x) => x.id === c.parentId) : undefined
  return p ? `${p.firstName} ${p.lastName}` : ""
}
const sportName = (id: string): string => L(dbs.db.sports.find((s) => s.id === id)?.name)
const LV: Record<string, string> = { beginner: "bg-muted text-muted-foreground", intermediate: "bg-info/12 text-info", advanced: "bg-primary/15 text-primary" }

const newOpen = ref(false)
function created(c: Client): void {
  router.push(`/staff/clients/${c.id}`)
}
</script>

<template>
  <div class="space-y-4">
    <PageHeader :title="t('nav.clients')" :description="t('sc.clients.desc', { n: dbs.db.clients.filter((c) => !c.deleted).length })">
      <template #actions>
        <Button v-if="money$" @click="newOpen = true"><UserPlus />{{ t("sc.client.newTitle") }}</Button>
      </template>
    </PageHeader>

    <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
      <div class="relative sm:w-80">
        <Search class="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
        <Input v-model="q" class="pl-8" :placeholder="t('picker.placeholder')" />
      </div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="c in CHIPS"
          :key="c"
          type="button"
          :class="cn('rounded-full border px-2.5 py-1 text-xs font-medium transition-colors', chip === c ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent')"
          @click="chip = c"
        >
          {{ t(`sc.clients.chip.${c}`) }}
        </button>
      </div>
    </div>

    <EmptyState v-if="!list.length" :icon="Users" :title="t('picker.noResults')" />
    <div v-else class="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{{ t("common.name") }}</TableHead>
            <TableHead class="hidden md:table-cell">{{ t("sc.clients.contact") }}</TableHead>
            <TableHead class="hidden sm:table-cell">{{ t("sc.clients.levels") }}</TableHead>
            <TableHead class="text-right">{{ t("sc.clients.noShows") }}</TableHead>
            <TableHead v-if="money$" class="text-right">{{ t("sc.clients.due") }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="c in shown" :key="c.id" class="cursor-pointer" @click="router.push(`/staff/clients/${c.id}`)">
            <TableCell>
              <div class="flex items-center gap-1.5">
                <NuxtLink :to="`/staff/clients/${c.id}`" class="font-medium hover:text-primary" @click.stop>{{ c.firstName }} {{ c.lastName }}</NuxtLink>
                <span v-if="c.parentId" class="inline-flex items-center gap-0.5 rounded bg-brand-sun/25 px-1 text-[10px] font-semibold text-brand-indigo" :title="t('sc.clients.childOf', { name: parentName(c) })">
                  <Baby class="size-3" />{{ ageOn(c.birthDate, today(dbs.db)) }}
                </span>
                <span v-if="!hasWaiver(dbs.db, c.id)" :title="t('sc.waiver.missing')"><FileWarning class="size-3.5 text-warning" /></span>
              </div>
              <p class="text-xs text-muted-foreground md:hidden">{{ c.parentId ? t("sc.clients.childOf", { name: parentName(c) }) : c.phone }}</p>
            </TableCell>
            <TableCell class="hidden md:table-cell">
              <p class="text-sm">{{ c.phone || "—" }}</p>
              <p class="text-xs text-muted-foreground">{{ c.parentId ? t("sc.clients.childOf", { name: parentName(c) }) : c.email }}</p>
            </TableCell>
            <TableCell class="hidden sm:table-cell">
              <div class="flex flex-wrap gap-1">
                <span v-for="(lv, sp) in c.levels" :key="sp" :class="cn('rounded px-1.5 py-0.5 text-[11px] font-medium', LV[lv ?? 'beginner'])">{{ sportName(sp) }} · {{ t(`level.${lv}`) }}</span>
                <span v-if="!Object.keys(c.levels).length" class="text-xs text-muted-foreground">—</span>
              </div>
            </TableCell>
            <TableCell class="text-right tabular-nums">
              <span :class="c.noShows > 0 ? 'rounded bg-destructive/12 px-1.5 font-semibold text-destructive' : 'text-muted-foreground'">{{ c.noShows }}</span>
            </TableCell>
            <TableCell v-if="money$" class="text-right tabular-nums">
              <span v-if="due(c.id) > 0" :class="oldDue(c.id) > 0 ? 'font-semibold text-destructive' : 'font-medium'" :title="oldDue(c.id) > 0 ? t('picker.oldDebt', { amount: eur(oldDue(c.id)) }) : ''">{{ eur(due(c.id)) }}</span>
              <span v-else class="text-muted-foreground">—</span>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <div v-if="list.length > limit" class="border-t p-2 text-center">
        <Button variant="ghost" size="sm" @click="limit += 60">{{ t("sc.showMore", { n: list.length - limit }) }}</Button>
      </div>
    </div>

    <StaffClientFormDialog v-model:open="newOpen" @saved="created" />
  </div>
</template>
