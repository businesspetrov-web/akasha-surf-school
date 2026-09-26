<!-- app/pages/staff/umbrellas.vue -->
<!-- Umbrellas & sunbeds at Perla: the beach plan with a live state per spot, the day's reservations
     and every reception action (arrived, extend hold, charge, cancel, reserve, walk-in). -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { ChevronLeft, ChevronRight, Umbrella } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { today } from "@/lib/domain/core"
import { activeReservation, holdUntil, releaseExpired, spotState, type SpotState } from "@/lib/domain/umbrellas"
import { addDays } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import BeachMap from "@/components/umbrellas/BeachMap.vue"
import UmbrellaSpotSheet from "@/components/umbrellas/UmbrellaSpotSheet.vue"
import UmbrellaReserveDialog from "@/components/umbrellas/UmbrellaReserveDialog.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const { t, day, eur } = useI18n()

// Holds that ran out on the demo clock are released whenever the page is viewed or the clock moves.
watch(() => dbs.db.settings.demoNow, () => releaseExpired(dbs.db), { immediate: true })

const date = ref(today(dbs.db))
const selected = ref<string | null>(null)
const reserveSpotId = ref<string | null>(null)
const reserveWalkIn = ref(false)
const reserveOpen = ref(false)

const spots = computed(() => dbs.db.spots.filter((s) => s.baseId === "perla"))
const hasSpots = computed(() => dbs.db.spots.some((s) => s.baseId === session.baseId))
const states = computed<Record<string, SpotState>>(() => Object.fromEntries(spots.value.map((s) => [s.id, spotState(dbs.db, s.id, date.value)])))
const captions = computed(() =>
  Object.fromEntries(
    spots.value.map((s) => {
      const r = activeReservation(dbs.db, s.id, date.value)
      return [s.id, r ? (r.status === "reserved" ? r.arriveBy : r.name.split(" ")[0]!) : ""]
    }),
  ),
)
const counts = computed(() => {
  const c: Record<SpotState, number> = { free: 0, reserved: 0, late: 0, occupied: 0, paid: 0 }
  for (const s of Object.values(states.value)) c[s] += 1
  return c
})
const list = computed(() =>
  dbs.db.umbrellaReservations
    .filter((r) => r.date === date.value && spots.value.some((s) => s.id === r.spotId))
    .map((r) => ({ r, spot: spots.value.find((s) => s.id === r.spotId)!, state: r.status === "released" || r.status === "cancelled" ? r.status : spotState(dbs.db, r.spotId, date.value) }))
    .sort((a, b) => a.r.arriveBy.localeCompare(b.r.arriveBy)),
)
const expected = computed(() => spots.value.reduce((s, x) => s + (states.value[x.id] !== "free" ? x.price : 0), 0))

function openReserve(spotId: string, walkIn: boolean): void {
  reserveSpotId.value = spotId
  reserveWalkIn.value = walkIn
  selected.value = null
  reserveOpen.value = true
}
const reserveSpot = computed(() => spots.value.find((s) => s.id === reserveSpotId.value) ?? null)

const PILL: Record<string, string> = {
  reserved: "bg-info/12 text-info",
  late: "bg-warning/15 text-warning-foreground",
  occupied: "bg-rented/15 text-rented",
  paid: "bg-success/12 text-success",
  released: "bg-muted text-muted-foreground line-through",
  cancelled: "bg-muted text-muted-foreground line-through",
  free: "bg-muted text-muted-foreground",
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('umb.title')" :description="t('umb.desc')">
      <template #actions>
        <div class="flex items-center gap-1">
          <Button variant="outline" size="icon" class="size-10" :aria-label="t('umb.prevDay')" @click="date = addDays(date, -1)"><ChevronLeft class="size-4" /></Button>
          <Input v-model="date" type="date" class="h-10 w-40" />
          <Button variant="outline" size="icon" class="size-10" :aria-label="t('umb.nextDay')" @click="date = addDays(date, 1)"><ChevronRight class="size-4" /></Button>
          <Button v-if="date !== today(dbs.db)" variant="ghost" class="h-10" @click="date = today(dbs.db)">{{ t("common.today") }}</Button>
        </div>
      </template>
    </PageHeader>

    <p v-if="!hasSpots" class="rounded-md border border-info/40 bg-info/10 px-3 py-2 text-sm text-info">{{ t("umb.perlaOnly") }}</p>

    <div class="grid grid-cols-3 gap-2 sm:grid-cols-5">
      <div v-for="s in (['free', 'reserved', 'late', 'occupied', 'paid'] as SpotState[])" :key="s" :class="cn('rounded-lg px-3 py-2', PILL[s])">
        <p class="text-[11px] font-medium">{{ t(`umb.state.${s}`) }}</p>
        <p class="text-xl font-bold tabular-nums">{{ counts[s] }}</p>
      </div>
    </div>

    <div class="grid gap-5 lg:grid-cols-[1fr_360px]">
      <div class="min-w-0 space-y-2">
        <BeachMap :spots="spots" :states="states" :captions="captions" :selected="selected" @select="selected = $event" />
        <p class="text-xs text-muted-foreground">{{ t("umb.mapHint", { amount: eur(expected) }) }}</p>
      </div>

      <Card>
        <CardHeader class="pb-2">
          <CardTitle class="text-base">{{ t("umb.listTitle", { date: day(date) }) }}</CardTitle>
        </CardHeader>
        <CardContent>
          <EmptyState v-if="!list.length" :icon="Umbrella" :title="t('umb.listEmpty')" />
          <ul v-else class="divide-y">
            <li v-for="x in list" :key="x.r.id">
              <button type="button" class="flex w-full items-center gap-3 py-2.5 text-left hover:bg-accent/50" @click="selected = x.spot.id">
                <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-indigo text-sm font-bold text-white tabular-nums">{{ x.spot.number }}</span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium">{{ x.r.name }}</span>
                  <span class="block text-xs text-muted-foreground tabular-nums">
                    {{ x.r.arriveBy }}<template v-if="x.r.status === 'reserved'"> → {{ holdUntil(dbs.db, x.r) }}</template> · {{ t(`umb.source.${x.r.source}`) }}
                  </span>
                </span>
                <span :class="cn('shrink-0 rounded-md px-2 py-0.5 text-xs font-medium', PILL[x.state])">{{ t(`umb.state.${x.state}`) }}</span>
              </button>
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>

    <UmbrellaSpotSheet v-model:spot-id="selected" :date="date" @reserve="openReserve" />
    <UmbrellaReserveDialog v-model:open="reserveOpen" :spot="reserveSpot" :date="date" :walk-in="reserveWalkIn" />
  </div>
</template>
