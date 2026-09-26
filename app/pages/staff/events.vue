<!-- app/pages/staff/events.vue -->
<!-- Events & camps (reception / manager). Events: online events with their sign-ups. Camps & blocks:
     slots and equipment blocked for camps (organised offline) or for other reasons, per base. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CalendarOff, PartyPopper, Plus, Tent, Trash2, TriangleAlert } from "lucide-vue-next"
import type { SlotBlock, SurfEvent } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { clientName, today } from "@/lib/domain/core"
import { affectedBookings, removeBlock, signupsOf } from "@/lib/domain/events"
import { cn } from "@/lib/utils"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, day } = useI18n()

const tab = ref<"events" | "camps">("events")
const showPast = ref(false)
const eventOpen = ref(false)
const editing = ref<SurfEvent | null>(null)
const campOpen = ref(false)
const removing = ref<SlotBlock | null>(null)

const base = computed(() => dbs.db.bases.find((b) => b.id === session.baseId))
const todayIso = computed(() => today(dbs.db))

const events = computed(() => {
  const list = dbs.db.events.filter((e) => e.baseId === session.baseId && (showPast.value || e.date >= todayIso.value))
  return [...list].sort((a, b) => {
    const pa = a.date < todayIso.value || a.status === "cancelled" ? 1 : 0
    const pb = b.date < todayIso.value || b.status === "cancelled" ? 1 : 0
    return pa - pb || (pa ? (b.date + b.start).localeCompare(a.date + a.start) : (a.date + a.start).localeCompare(b.date + b.start))
  })
})
const upcomingCount = computed(() => dbs.db.events.filter((e) => e.baseId === session.baseId && e.status !== "cancelled" && e.date >= todayIso.value).length)
const signedTotal = computed(() =>
  dbs.db.events.filter((e) => e.baseId === session.baseId && e.status !== "cancelled" && e.date >= todayIso.value).reduce((n, e) => n + signupsOf(dbs.db, e.id).length, 0),
)

const blocks = computed(() =>
  dbs.db.blocks
    .filter((b) => b.baseId === session.baseId && (showPast.value || b.date >= todayIso.value))
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
    .map((b) => ({ b, affected: affectedBookings(dbs.db, b) })),
)
const blockDays = computed(() => {
  const out: { date: string; items: typeof blocks.value }[] = []
  for (const x of blocks.value) {
    const last = out.at(-1)
    if (last && last.date === x.b.date) last.items.push(x)
    else out.push({ date: x.b.date, items: [x] })
  }
  return out
})

function poolLabel(poolId: string): string {
  const p = dbs.db.pools.find((x) => x.id === poolId)
  if (!p) return poolId
  return p.tier ? `${t(`equip.${p.kind}`)} (${t(`tier.${p.tier}`)})` : t(`equip.${p.kind}`)
}
function sportsLabel(b: SlotBlock): string {
  if (b.sports.length === 0) return t("events.allSports")
  return b.sports.map((s) => L(dbs.db.sports.find((x) => x.id === s)?.name)).join(", ")
}
function staffName(id: string): string {
  return dbs.db.staff.find((s) => s.id === id)?.name ?? id
}

function newEvent(): void {
  editing.value = null
  eventOpen.value = true
}
function edit(e: SurfEvent): void {
  editing.value = e
  eventOpen.value = true
}
function doRemove(): void {
  if (!removing.value) return
  const id = removing.value.id
  run((db, actor) => removeBlock(db, actor, id), "events.blockRemoved")
  removing.value = null
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('events.pageTitle')" :description="t('events.pageDesc', { base: L(base?.name) })">
      <template #actions>
        <Button v-if="tab === 'events'" @click="newEvent"><Plus class="size-4" />{{ t("events.newEvent") }}</Button>
        <Button v-else @click="campOpen = true"><Plus class="size-4" />{{ t("events.newCamp") }}</Button>
      </template>
    </PageHeader>

    <Tabs v-model="tab" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <TabsList>
          <TabsTrigger value="events"><span class="inline-flex items-center gap-1.5"><PartyPopper class="size-4" />{{ t("events.tabEvents") }}</span></TabsTrigger>
          <TabsTrigger value="camps"><span class="inline-flex items-center gap-1.5"><Tent class="size-4" />{{ t("events.tabCamps") }}</span></TabsTrigger>
        </TabsList>
        <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input v-model="showPast" type="checkbox" class="size-3.5 accent-[var(--primary)]" />
          {{ t("events.showPast") }}
        </label>
      </div>

      <TabsContent value="events" class="space-y-4">
        <div class="grid grid-cols-2 gap-3 sm:max-w-md">
          <div class="rounded-lg border bg-card p-3">
            <p class="text-xs text-muted-foreground">{{ t("events.upcoming") }}</p>
            <p class="text-2xl font-bold tabular-nums">{{ upcomingCount }}</p>
          </div>
          <div class="rounded-lg border bg-card p-3">
            <p class="text-xs text-muted-foreground">{{ t("events.signedUpUpcoming") }}</p>
            <p class="text-2xl font-bold tabular-nums">{{ signedTotal }}</p>
          </div>
        </div>
        <EmptyState v-if="events.length === 0" :icon="PartyPopper" :title="t('events.emptyTitle')" :description="t('events.emptyDesc')">
          <Button size="sm" class="mt-2" @click="newEvent"><Plus class="size-4" />{{ t("events.newEvent") }}</Button>
        </EmptyState>
        <StaffEventCard v-for="e in events" :key="e.id" :event="e" @edit="edit" />
      </TabsContent>

      <TabsContent value="camps" class="space-y-4">
        <div class="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
          <Tent class="mt-0.5 size-4 shrink-0 text-primary" />
          <p>{{ t("events.campsIntro") }}</p>
        </div>
        <EmptyState v-if="blocks.length === 0" :icon="CalendarOff" :title="t('events.noBlocks')" :description="t('events.noBlocksDesc')" />
        <section v-for="g in blockDays" :key="g.date" class="space-y-2">
          <h2 class="text-sm font-semibold text-muted-foreground first-letter:uppercase">{{ day(g.date, { weekday: "long", day: "numeric", month: "long" }) }}</h2>
          <Card v-for="x in g.items" :key="x.b.id" class="gap-0 p-4">
            <div class="flex flex-wrap items-start gap-3">
              <div class="w-28 shrink-0">
                <p class="whitespace-nowrap text-base font-semibold tabular-nums">{{ x.b.start }}–{{ x.b.end }}</p>
                <StatusPill :status="x.b.kind" :label="t(`events.kind.${x.b.kind}`)" :tone="x.b.kind === 'camp' ? 'violet' : 'slate'" class="mt-1" />
              </div>
              <div class="min-w-0 flex-1 space-y-1 text-sm">
                <p class="font-medium">{{ x.b.reason }}</p>
                <p class="text-xs text-muted-foreground">{{ t("events.sportsBlocked") }}: {{ sportsLabel(x.b) }}</p>
                <div v-if="x.b.equipment.length" class="flex flex-wrap gap-1.5 pt-0.5">
                  <span v-for="u in x.b.equipment" :key="u.poolId" class="rounded-md bg-muted px-2 py-0.5 text-xs">{{ poolLabel(u.poolId) }} × {{ u.qty }}</span>
                </div>
                <p class="text-[11px] text-muted-foreground">{{ t("events.createdBy", { name: staffName(x.b.createdBy) }) }}</p>
              </div>
              <Button size="icon" variant="ghost" class="text-muted-foreground hover:text-destructive" :aria-label="t('events.removeBlock')" @click="removing = x.b">
                <Trash2 class="size-4" />
              </Button>
            </div>
            <div v-if="x.affected.length" :class="cn('mt-3 rounded-md border border-warning/50 bg-warning/10 p-2.5 text-xs')">
              <p class="flex items-center gap-1.5 font-medium text-warning-foreground"><TriangleAlert class="size-3.5" />{{ t("events.affectedTitle", { n: x.affected.length }) }}</p>
              <ul class="mt-1 space-y-0.5">
                <li v-for="bk in x.affected" :key="bk.id">{{ bk.code }} · {{ bk.start }} · {{ L(dbs.db.sports.find((s) => s.id === bk.sportId)?.name) }} · {{ clientName(dbs.db, bk.clientId) }}</li>
              </ul>
            </div>
          </Card>
        </section>
      </TabsContent>
    </Tabs>

    <EventDialog v-model:open="eventOpen" :event="editing" />
    <CampDialog v-model:open="campOpen" />

    <AlertDialog :open="!!removing" @update:open="(v: boolean) => { if (!v) removing = null }">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("events.removeBlock") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("events.removeBlockText") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.back") }}</AlertDialogCancel>
          <AlertDialogAction @click="doRemove">{{ t("common.delete") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
