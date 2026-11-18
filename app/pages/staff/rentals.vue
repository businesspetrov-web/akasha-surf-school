<!-- app/pages/staff/rentals.vue -->
<!-- Rentals & MultiSport at the current base: live board with countdowns and returns, a new-rental
     dialog, free equipment for the rest of the day, today's returns, and the MultiSport marks.
     Rental deposits: returning the gear is one step, settling the deposit (refund / retain) the
     next — the settle dialog opens right after a return and stays reachable from the history. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { AlarmClock, CircleCheck, Hammer, Plus, Timer, Waves } from "lucide-vue-next"
import { toast } from "vue-sonner"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { canHandleMoney, clientName, nowHm, sportOf, tierFor, today } from "@/lib/domain/core"
import { returnRental, rentalMinutesLeft } from "@/lib/domain/bookings"
import { depositOf } from "@/lib/domain/deposits"
import { rentalPrice } from "@/lib/domain/pricing"
import { fromMin, toMin } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import RentalActiveCard from "@/components/staff/rentals/RentalActiveCard.vue"
import RentalEquipmentOverview from "@/components/staff/rentals/RentalEquipmentOverview.vue"
import RentalNewDialog from "@/components/staff/rentals/RentalNewDialog.vue"
import RentalDamageDialog from "@/components/staff/rentals/RentalDamageDialog.vue"
import MultisportPanel from "@/components/staff/rentals/MultisportPanel.vue"
import DepositSettleDialog from "@/components/staff/rentals/DepositSettleDialog.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, eur } = useI18n()

const tab = ref("rentals")
const newOpen = ref(false)
const returnId = ref<string | null>(null)
const returnOpen = ref(false)
const damageId = ref<string | null>(null)
const damageOpen = computed({ get: () => !!damageId.value, set: (v) => !v && (damageId.value = null) })

const canCharge = computed(() => !!session.actor && canHandleMoney(session.actor))
const todays = computed(() => dbs.db.bookings.filter((b) => b.kind === "rental" && b.baseId === session.baseId && b.date === today(dbs.db)))

// Most urgent first: overdue, ending soon, the rest by end time; open rentals and later starts last.
const active = computed(() =>
  todays.value
    .filter((b) => b.status === "booked")
    .sort((a, b) => {
      const la = rentalMinutesLeft(dbs.db, a) ?? 10_000
      const lb = rentalMinutesLeft(dbs.db, b) ?? 10_000
      return la - lb || a.start.localeCompare(b.start)
    }),
)
const returned = computed(() =>
  todays.value.filter((b) => b.status === "completed").sort((a, b) => (b.returnedAt ?? "").localeCompare(a.returnedAt ?? "")),
)
const msCount = computed(() => dbs.db.multisport.filter((c) => c.baseId === session.baseId && c.date === today(dbs.db)).length)

const stats = computed(() => {
  const running = active.value.filter((b) => toMin(b.start) <= toMin(nowHm(dbs.db)))
  const overdue = running.filter((b) => (rentalMinutesLeft(dbs.db, b) ?? 1) <= 0).length
  const soon = running.filter((b) => {
    const l = rentalMinutesLeft(dbs.db, b)
    return l !== null && l > 0 && l <= 5
  }).length
  const revenue = dbs.db.tab
    .filter((e) => e.baseId === session.baseId && e.date === today(dbs.db) && (e.source === "rental" || e.source === "insurance"))
    .reduce((s, e) => s + e.amount, 0)
  return { running: running.reduce((n, b) => n + b.seats, 0), overdue, soon, revenue }
})

// Alerts 5 minutes before the end and at the end — once per rental, as the demo clock moves.
const alerted = new Set<string>()
watch(
  () => active.value.map((b) => [b.id, rentalMinutesLeft(dbs.db, b)] as const),
  (list, prev) => {
    for (const [id, left] of list) {
      if (left === null) continue
      const b = active.value.find((x) => x.id === id)!
      const who = `${clientName(dbs.db, b.clientId)} · ${L(sportOf(dbs.db, b.sportId).name)} × ${b.seats}`
      if (left <= 0 && !alerted.has(`${id}:0`)) {
        alerted.add(`${id}:0`)
        alerted.add(`${id}:5`)
        if (prev) toast.error(t("rent.alertEnded", { who }), { duration: 10_000 })
      } else if (left <= 5 && left > 0 && !alerted.has(`${id}:5`)) {
        alerted.add(`${id}:5`)
        if (prev) toast.warning(t("rent.alertSoon", { who, min: left }), { duration: 10_000 })
      }
    }
  },
  { immediate: true },
)

const toReturn = computed(() => dbs.db.bookings.find((b) => b.id === returnId.value) ?? null)
// What an open rental will cost now: every started hour.
const openCharge = computed(() => {
  const b = toReturn.value
  if (!b || b.durationMin !== null) return null
  const mins = Math.max(1, toMin(nowHm(dbs.db)) - toMin(b.start))
  const hours = Math.ceil(mins / 60)
  const sport = sportOf(dbs.db, b.sportId)
  const kinds = sport.equipment.map((kind) => ({ kind, tier: tierFor(kind, b.level, sport) }))
  return { mins, hours, price: rentalPrice(dbs.db, kinds, b.seats, "hours", hours) }
})
function askReturn(id: string): void {
  returnId.value = id
  returnOpen.value = true
}
// The dialog closes itself before the action's click handler runs, so the id lives in its own ref.
function doReturn(): void {
  const id = returnId.value
  returnOpen.value = false
  if (!id) return
  const done = run((db, actor) => returnRental(db, actor, id), "rent.returned")
  // Gear is back — now ask about the deposit (separately; "later" leaves it held).
  const dep = done ? depositOf(dbs.db, id) : undefined
  if (dep?.status === "held" && canCharge.value) openSettle(dep.id, true)
}

const settleId = ref<string | null>(null)
const settleAfterReturn = ref(false)
const settleDeposit = computed(() => dbs.db.deposits.find((d) => d.id === settleId.value) ?? null)
const settleOpen = computed({ get: () => !!settleId.value, set: (v) => !v && (settleId.value = null) })
function openSettle(id: string, afterReturn = false): void {
  settleAfterReturn.value = afterReturn
  settleId.value = id
}
const DEP_TONE = { held: "amber", refunded: "green", retained: "red" } as const
const depByBooking = computed(() => new Map(returned.value.map((b) => [b.id, depositOf(dbs.db, b.id)] as const).filter(([, d]) => !!d)))

const damageBooking = computed(() => dbs.db.bookings.find((b) => b.id === damageId.value) ?? null)
function damageTotal(id: string): number {
  return dbs.db.tab.filter((e) => e.refId === id && e.source === "other" && e.amount > 0).reduce((s, e) => s + e.amount, 0)
}
function endOf(b: { start: string; durationMin: number | null }): string {
  return b.durationMin === null ? "…" : fromMin(toMin(b.start) + b.durationMin)
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('rent.title')" :description="t('rent.desc', { base: L(dbs.db.bases.find((b) => b.id === session.baseId)?.name) })">
      <template #actions>
        <Button class="h-10" @click="newOpen = true"><Plus class="size-4" />{{ t("rent.new") }}</Button>
      </template>
    </PageHeader>

    <Tabs v-model="tab" class="space-y-4">
      <TabsList class="h-11 w-full sm:w-auto">
        <TabsTrigger value="rentals" class="h-9 flex-1 px-4 sm:flex-none">{{ t("rent.tabRentals") }} · {{ active.length }}</TabsTrigger>
        <TabsTrigger value="multisport" class="h-9 flex-1 px-4 sm:flex-none">MultiSport · {{ msCount }}</TabsTrigger>
      </TabsList>

      <TabsContent value="rentals" class="space-y-5">
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard :label="t('rent.statOut')" :value="stats.running" :icon="Waves" />
          <StatCard :label="t('rent.statSoon')" :value="stats.soon" :icon="AlarmClock" :tone="stats.soon ? 'warning' : 'default'" />
          <StatCard :label="t('rent.statOverdue')" :value="stats.overdue" :icon="Timer" :tone="stats.overdue ? 'danger' : 'default'" />
          <StatCard :label="t('rent.statRevenue')" :value="eur(stats.revenue)" :icon="CircleCheck" tone="success" />
        </div>

        <div class="grid gap-5 lg:grid-cols-[1fr_340px]">
          <section class="min-w-0 space-y-3">
            <h2 class="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{{ t("rent.boardTitle") }}</h2>
            <EmptyState v-if="!active.length" :icon="Waves" :title="t('rent.emptyTitle')" :description="t('rent.emptyDesc')">
              <Button class="mt-2 h-10" @click="newOpen = true"><Plus class="size-4" />{{ t("rent.new") }}</Button>
            </EmptyState>
            <div v-else class="grid gap-3 sm:grid-cols-2">
              <RentalActiveCard v-for="b in active" :key="b.id" :booking="b" :can-charge="canCharge" @return="askReturn" @damage="damageId = $event" />
            </div>
          </section>
          <RentalEquipmentOverview :base-id="session.baseId" />
        </div>

        <Card>
          <CardHeader class="pb-2">
            <CardTitle class="text-base">{{ t("rent.historyTitle", { n: returned.length }) }}</CardTitle>
          </CardHeader>
          <CardContent>
            <p v-if="!returned.length" class="py-4 text-center text-sm text-muted-foreground">{{ t("rent.historyEmpty") }}</p>
            <ul v-else class="divide-y">
              <li v-for="b in returned" :key="b.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
                <AppIcon :name="sportOf(dbs.db, b.sportId).icon" class="size-4 shrink-0 text-muted-foreground" />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium">{{ clientName(dbs.db, b.clientId) }} <span class="font-normal text-muted-foreground">· {{ L(sportOf(dbs.db, b.sportId).name) }} × {{ b.seats }}</span></p>
                  <p class="text-xs text-muted-foreground tabular-nums">
                    {{ b.code }} · {{ b.start }} – {{ endOf(b) }} · {{ t("rent.returnedAt", { time: b.returnedAt?.slice(11, 16) ?? "—" }) }}
                    <span v-if="damageTotal(b.id)" class="font-medium text-destructive"> · {{ t("rent.damageShort") }} {{ eur(damageTotal(b.id)) }}</span>
                  </p>
                </div>
                <span class="text-sm font-semibold tabular-nums">{{ eur(b.price) }}</span>
                <StatusPill :status="b.paidBy" />
                <template v-if="depByBooking.get(b.id)">
                  <Button
                    v-if="depByBooking.get(b.id)!.status === 'held' && canCharge"
                    variant="outline"
                    size="sm"
                    class="h-9 border-warning/60"
                    @click="openSettle(depByBooking.get(b.id)!.id)"
                  >
                    {{ t("dep.settleShort", { amount: eur(depByBooking.get(b.id)!.amount) }) }}
                  </Button>
                  <StatusPill v-else :status="depByBooking.get(b.id)!.status" :tone="DEP_TONE[depByBooking.get(b.id)!.status]" :label="t(`dep.status.${depByBooking.get(b.id)!.status}`)" />
                </template>
                <Button v-if="canCharge" variant="ghost" size="sm" class="h-9" @click="damageId = b.id"><Hammer class="size-3.5" />{{ t("rent.damageShort") }}</Button>
              </li>
            </ul>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="multisport">
        <MultisportPanel :base-id="session.baseId" />
      </TabsContent>
    </Tabs>

    <RentalNewDialog v-model:open="newOpen" :base-id="session.baseId" />
    <RentalDamageDialog v-model:open="damageOpen" :booking="damageBooking" />
    <DepositSettleDialog v-model:open="settleOpen" :deposit="settleDeposit" :after-return="settleAfterReturn" />

    <AlertDialog v-model:open="returnOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("rent.returnTitle") }}</AlertDialogTitle>
          <AlertDialogDescription v-if="toReturn">
            {{ clientName(dbs.db, toReturn.clientId) }} · {{ L(sportOf(dbs.db, toReturn.sportId).name) }} × {{ toReturn.seats }} · {{ toReturn.code }}
            <span v-if="openCharge" class="mt-2 block rounded-md bg-muted p-2 text-foreground">
              {{ t("rent.returnOpen", { min: openCharge.mins, hours: openCharge.hours, price: eur(openCharge.price) }) }}
            </span>
            <span v-else class="mt-2 block">{{ t("rent.returnFixed") }}</span>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="doReturn">{{ t("rent.returnConfirm") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
