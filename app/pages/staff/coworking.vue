<!-- app/pages/staff/coworking.vue -->
<!-- Co-working at the current base: seats used of the limit, today's visitors, check-in, and the
     one free coffee per day (further coffees go onto the tab). -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Coffee, Laptop, Plus, RotateCcw, Users, Wallet } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { clientName, money, today } from "@/lib/domain/core"
import { coworkToday, FREE_COFFEE_ITEM, takeFreeCoffee, unmarkFreeCoffee } from "@/lib/domain/cowork"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import CoworkCheckInDialog from "@/components/staff/coworking/CoworkCheckInDialog.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, eur } = useI18n()
const checkInOpen = ref(false)

const visits = computed(() => [...coworkToday(dbs.db, session.baseId)].sort((a, b) => clientName(dbs.db, a.clientId).localeCompare(clientName(dbs.db, b.clientId))))
const seats = computed(() => dbs.db.settings.coworkSeats)
const used = computed(() => visits.value.length)
const pct = computed(() => Math.min(100, Math.round((used.value / Math.max(1, seats.value)) * 100)))
const coffeePrice = computed(() => dbs.db.menu.find((m) => m.id === FREE_COFFEE_ITEM)?.price ?? 0)
const revenue = computed(() =>
  money(dbs.db.tab.filter((e) => e.source === "coworking" && e.baseId === session.baseId && e.date === today(dbs.db)).reduce((s, e) => s + e.amount, 0)),
)
const extraCoffees = computed(() => {
  const ids = new Set(visits.value.map((v) => v.clientId))
  return dbs.db.tab.filter((e) => e.date === today(dbs.db) && e.clientId && ids.has(e.clientId) && e.description.includes("(co-working)")).length
})
function extrasOf(clientId: string): number {
  return dbs.db.tab.filter((e) => e.date === today(dbs.db) && e.clientId === clientId && e.description.includes("(co-working)")).length
}
function dueOf(clientId: string): number {
  return money(dbs.db.tab.filter((e) => e.clientId === clientId && !e.paymentId).reduce((s, e) => s + e.amount, 0))
}

function coffee(visitId: string, free: boolean): void {
  run((db, actor) => takeFreeCoffee(db, actor, visitId), free ? "cw.freeCoffeeDone" : "cw.extraCoffeeDone")
}
function undoCoffee(visitId: string): void {
  run((db, actor) => unmarkFreeCoffee(db, actor, visitId), "cw.freeCoffeeUndone")
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('cw.title')" :description="t('cw.desc', { base: dbs.db.bases.find((b) => b.id === session.baseId)?.name[session.lang] ?? '' })">
      <template #actions>
        <Button class="h-10" :disabled="used >= seats" @click="checkInOpen = true"><Plus class="size-4" />{{ t("cw.checkIn") }}</Button>
      </template>
    </PageHeader>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Card class="col-span-2 p-5">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">{{ t("cw.seats") }} <InfoHint :text="t('cw.seatsHint')" /></p>
            <p class="mt-2 text-3xl font-bold tabular-nums">{{ used }}<span class="text-lg text-muted-foreground"> / {{ seats }}</span></p>
          </div>
          <div class="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary"><Laptop class="size-5" /></div>
        </div>
        <div class="mt-3 h-2.5 overflow-hidden rounded-full bg-muted">
          <div :class="cn('h-full rounded-full transition-all', pct >= 100 ? 'bg-destructive' : pct >= 75 ? 'bg-warning' : 'bg-primary')" :style="{ width: `${pct}%` }" />
        </div>
        <p class="mt-2 text-xs text-muted-foreground">{{ used >= seats ? t("cw.fullShort") : t("cw.left", { n: seats - used }) }}</p>
      </Card>
      <StatCard :label="t('cw.statRevenue')" :value="eur(revenue)" :icon="Wallet" tone="success" :hint="t('cw.dayPrice', { price: eur(dbs.db.settings.coworkDayPrice) })" />
      <StatCard :label="t('cw.statCoffee')" :value="`${visits.filter((v) => v.freeCoffeeTaken).length} + ${extraCoffees}`" :icon="Coffee" :hint="t('cw.statCoffeeHint')" />
    </div>

    <Card>
      <CardHeader class="pb-2">
        <CardTitle class="text-base">{{ t("cw.todayTitle", { n: used }) }}</CardTitle>
      </CardHeader>
      <CardContent>
        <EmptyState v-if="!visits.length" :icon="Users" :title="t('cw.empty')">
          <Button class="mt-2 h-10" @click="checkInOpen = true"><Plus class="size-4" />{{ t("cw.checkIn") }}</Button>
        </EmptyState>
        <ul v-else class="divide-y">
          <li v-for="v in visits" :key="v.id" class="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <div class="min-w-0 flex-1 basis-40">
              <p class="truncate font-medium">{{ clientName(dbs.db, v.clientId) }}</p>
              <p class="text-xs text-muted-foreground">
                <span :class="cn('mr-1 rounded px-1.5 py-0.5 font-medium', v.pass === 'day' ? 'bg-info/12 text-info' : 'bg-primary/12 text-primary')">{{ t(`cw.pass.${v.pass}`) }}</span>
                <template v-if="dueOf(v.clientId) > 0">{{ t("cw.due", { amount: eur(dueOf(v.clientId)) }) }}</template>
                <template v-if="extrasOf(v.clientId)"> · {{ t("cw.extras", { n: extrasOf(v.clientId) }) }}</template>
              </p>
            </div>
            <div class="flex items-center gap-2">
              <Button v-if="!v.freeCoffeeTaken" class="h-11" @click="coffee(v.id, true)"><Coffee class="size-4" />{{ t("cw.freeCoffee") }}</Button>
              <template v-else>
                <span class="inline-flex h-11 items-center gap-1 rounded-md bg-success/12 px-2.5 text-xs font-medium text-success">
                  <Coffee class="size-4" />{{ t("cw.freeTaken") }}
                  <button type="button" class="ml-1 rounded p-1 text-success/70 hover:bg-success/15 hover:text-success" :title="t('cw.undoFree')" :aria-label="t('cw.undoFree')" @click="undoCoffee(v.id)"><RotateCcw class="size-3.5" /></button>
                </span>
                <Button variant="outline" class="h-11" @click="coffee(v.id, false)"><Plus class="size-4" />{{ t("cw.extraCoffee", { price: eur(coffeePrice) }) }}</Button>
              </template>
            </div>
          </li>
        </ul>
      </CardContent>
    </Card>

    <CoworkCheckInDialog v-model:open="checkInOpen" :base-id="session.baseId" />
  </div>
</template>
