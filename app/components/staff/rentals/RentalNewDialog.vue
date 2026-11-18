<!-- app/components/staff/rentals/RentalNewDialog.vue -->
<!-- New rental at the desk: client, sport, level (→ beginner/advanced board), quantity, start,
     per hour / full day / open-ended, insurance, pay now in cash or put it on the tab, and the
     cash deposit held while the gear is out (prefilled from settings × qty, can be 0). -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { TriangleAlert } from "lucide-vue-next"
import type { BaseId, Level, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { baseOf, clientOf, nowHm, sportOf, tierFor, today } from "@/lib/domain/core"
import { createRental } from "@/lib/domain/bookings"
import { defaultDeposit, takeDeposit } from "@/lib/domain/deposits"
import { equipmentFor, equipmentLeft } from "@/lib/domain/availability"
import { rentalPrice, type RentalMode } from "@/lib/domain/pricing"
import { hasWaiver } from "@/lib/domain/clients"
import { money } from "@/lib/domain/core"
import { toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ baseId: BaseId }>()
const emit = defineEmits<{ created: [id: string] }>()
const dbs = useDb()
const run = useRun()
const { t, L, eur } = useI18n()

const clientId = ref<string | null>(null)
const sportId = ref<SportId | null>(null)
const level = ref<Level>("beginner")
const qty = ref(1)
const start = ref("09:00")
const mode = ref<RentalMode>("hours")
const hours = ref(1)
const insurance = ref(true)
const pay = ref<"cash" | "unpaid">("unpaid")
const deposit = ref<number | string>(0)
const depositMethod = ref<"cash" | "card">("cash")
const depositTouched = ref(false)

const base = computed(() => baseOf(dbs.db, props.baseId))
const sports = computed(() => dbs.db.sports.filter((s) => s.rental && s.bases.includes(props.baseId)))
const sport = computed(() => (sportId.value ? sportOf(dbs.db, sportId.value) : null))
const client = computed(() => clientOf(dbs.db, clientId.value))

function reset(): void {
  clientId.value = null
  sportId.value = sports.value[0]?.id ?? null
  level.value = "beginner"
  qty.value = 1
  const now = toMin(nowHm(dbs.db))
  start.value = now < toMin(base.value.open) ? base.value.open : nowHm(dbs.db)
  mode.value = "hours"
  hours.value = 1
  insurance.value = true
  pay.value = "unpaid"
  deposit.value = defaultDeposit(dbs.db, 1)
  depositMethod.value = "cash"
  depositTouched.value = false
}
watch(open, (v) => v && reset(), { immediate: true })
// The client's own level for the chosen sport picks the board tier.
watch([clientId, sportId], () => {
  const l = sportId.value ? client.value?.levels[sportId.value] : undefined
  if (l) level.value = l
})

// The deposit follows the quantity until the desk types its own amount.
watch(qty, (q) => {
  if (!depositTouched.value) deposit.value = defaultDeposit(dbs.db, q)
})
const depositValue = computed(() => (deposit.value === "" ? 0 : Number(deposit.value)))

const startMin = computed(() => (/^\d{2}:\d{2}$/.test(start.value) ? toMin(start.value) : NaN))
const endMin = computed(() => {
  if (Number.isNaN(startMin.value)) return NaN
  if (mode.value === "hours") return startMin.value + Math.round(hours.value * 60)
  return toMin(base.value.close)
})
const maxHours = computed(() => Math.max(1, Math.floor((toMin(base.value.close) - (Number.isNaN(startMin.value) ? 0 : startMin.value)) / 60)))

const availability = computed(() => {
  if (!sportId.value || Number.isNaN(endMin.value)) return []
  const eq = equipmentFor(dbs.db, props.baseId, sportId.value, level.value, qty.value)
  if (!eq.ok) return []
  return eq.value.map((u) => {
    const p = dbs.db.pools.find((x) => x.id === u.poolId)!
    const left = equipmentLeft(dbs.db, u.poolId, today(dbs.db), startMin.value, endMin.value)
    return { pool: p, left, enough: left >= u.qty }
  })
})

const price = computed(() => {
  if (!sport.value || mode.value === "open") return 0
  const kinds = sport.value.equipment.map((kind) => ({ kind, tier: tierFor(kind, level.value, sport.value!) }))
  return rentalPrice(dbs.db, kinds, qty.value, mode.value, hours.value)
})
const insuranceFee = computed(() => (insurance.value ? money(dbs.db.settings.rentalInsuranceFee * qty.value) : 0))
const total = computed(() => money(price.value + insuranceFee.value))

const errors = computed(() => {
  const e: string[] = []
  if (!clientId.value) e.push(t("rent.errClient"))
  if (!sportId.value) e.push(t("rent.errSport"))
  if (!(qty.value >= 1)) e.push(t("rent.qtyMin"))
  if (Number.isNaN(startMin.value) || startMin.value < toMin(base.value.open) || startMin.value >= toMin(base.value.close)) e.push(t("rent.outsideHours"))
  else if (endMin.value > toMin(base.value.close)) e.push(t("rent.pastClosing", { close: base.value.close }))
  if (mode.value === "hours" && !(hours.value >= 1)) e.push(t("rent.hoursMin"))
  if (availability.value.some((a) => !a.enough)) e.push(t("rent.errEquipment"))
  if (!Number.isFinite(depositValue.value) || depositValue.value < 0 || depositValue.value > 10000) e.push(t("dep.amountInvalid"))
  return e
})

function submit(): void {
  if (errors.value.length || !clientId.value || !sportId.value) return
  const b = run(
    (db, actor) =>
      createRental(db, actor, {
        clientId: clientId.value!,
        baseId: props.baseId,
        sportId: sportId.value!,
        level: level.value,
        qty: qty.value,
        date: today(db),
        start: start.value,
        mode: mode.value,
        hours: hours.value,
        insurance: insurance.value,
        pay: total.value > 0 ? pay.value : "unpaid",
      }),
    "rent.created",
  )
  if (b) {
    const amount = depositValue.value
    const method = depositMethod.value
    if (amount > 0) run((db, actor) => takeDeposit(db, actor, b.id, amount, method))
    open.value = false
    emit("created", b.id)
  }
}

const MODES: RentalMode[] = ["hours", "day", "open"]
const LEVELS: Level[] = ["beginner", "intermediate", "advanced"]
const seg = (on: boolean) => cn("h-10 flex-1 rounded-md border text-sm font-medium transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92vh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{{ t("rent.newTitle") }}</DialogTitle>
        <DialogDescription>{{ t("rent.newDesc", { base: L(base.name) }) }}</DialogDescription>
      </DialogHeader>

      <div class="space-y-4">
        <div class="space-y-1.5">
          <Label>{{ t("common.client") }}</Label>
          <ClientPicker v-model="clientId" />
          <p v-if="clientId && !hasWaiver(dbs.db, clientId)" class="inline-flex items-center gap-1 text-xs text-warning-foreground">
            <TriangleAlert class="size-3.5 text-warning" />{{ t("rent.noWaiver") }}
          </p>
        </div>

        <div class="space-y-1.5">
          <Label>{{ t("common.sport") }}</Label>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <button v-for="s in sports" :key="s.id" type="button" :class="cn(seg(sportId === s.id), 'flex h-14 flex-col items-center justify-center gap-0.5 text-xs')" @click="sportId = s.id">
              <AppIcon :name="s.icon" class="size-4" />{{ L(s.name) }}
            </button>
          </div>
        </div>

        <div v-if="sport?.tiered" class="space-y-1.5">
          <Label class="flex items-center gap-1.5">{{ t("common.level") }} <InfoHint :text="t('rent.levelHint')" /></Label>
          <div class="flex gap-2">
            <button v-for="l in LEVELS" :key="l" type="button" :class="seg(level === l)" @click="level = l">{{ t(`level.${l}`) }}</button>
          </div>
          <p class="text-xs text-muted-foreground">{{ t("rent.board") }}: {{ t(`tier.${level === "beginner" ? "beginner" : "advanced"}`) }}</p>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <Label>{{ t("rent.qty") }}</Label>
            <div class="flex h-10 items-center rounded-md border">
              <button type="button" class="h-full w-10 text-lg font-semibold hover:bg-accent disabled:opacity-40" :disabled="qty <= 1" @click="qty--">−</button>
              <span class="flex-1 text-center font-semibold tabular-nums">{{ qty }}</span>
              <button type="button" class="h-full w-10 text-lg font-semibold hover:bg-accent" @click="qty++">+</button>
            </div>
          </div>
          <div class="space-y-1.5">
            <Label for="rent-start">{{ t("rent.start") }}</Label>
            <Input id="rent-start" v-model="start" type="time" step="300" class="h-10" />
          </div>
        </div>

        <div class="space-y-1.5">
          <Label>{{ t("rent.mode") }}</Label>
          <div class="flex gap-2">
            <button v-for="m in MODES" :key="m" type="button" :class="seg(mode === m)" @click="mode = m">{{ t(`rent.mode.${m}`) }}</button>
          </div>
          <div v-if="mode === 'hours'" class="flex items-center gap-2 pt-1">
            <span class="text-sm text-muted-foreground">{{ t("rent.hours") }}</span>
            <div class="flex flex-wrap gap-1.5">
              <button v-for="h in Math.min(maxHours, 6)" :key="h" type="button" :class="cn('size-10 rounded-md border text-sm font-semibold', hours === h ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent')" @click="hours = h">{{ h }}</button>
            </div>
          </div>
          <p v-else-if="mode === 'day'" class="text-xs text-muted-foreground">{{ t("rent.dayHint", { close: base.close }) }}</p>
          <p v-else class="text-xs text-muted-foreground">{{ t("rent.openHint") }}</p>
        </div>

        <div v-if="availability.length" class="rounded-md border bg-muted/40 p-3 text-sm">
          <p v-for="a in availability" :key="a.pool.id" :class="cn('flex justify-between', !a.enough && 'font-semibold text-destructive')">
            <span>{{ t(`equip.${a.pool.kind}`) }}<span v-if="a.pool.tier"> · {{ t(`rent.tierShort.${a.pool.tier}`) }}</span></span>
            <span class="tabular-nums">{{ t("rent.freeN", { n: Math.max(0, a.left) }) }}</span>
          </p>
        </div>

        <label class="flex cursor-pointer items-start gap-3 rounded-md border p-3">
          <Checkbox v-model="insurance" class="mt-0.5" />
          <span class="text-sm">
            <span class="font-medium">{{ t("rent.insurance", { fee: eur(dbs.db.settings.rentalInsuranceFee) }) }}</span>
            <span class="block text-xs text-muted-foreground">{{ t("rent.insuranceHint") }}</span>
          </span>
        </label>

        <div v-if="total > 0" class="space-y-1.5">
          <Label>{{ t("rent.payment") }}</Label>
          <div class="flex gap-2">
            <button type="button" :class="seg(pay === 'cash')" @click="pay = 'cash'">{{ t("rent.payCash") }}</button>
            <button type="button" :class="seg(pay === 'unpaid')" @click="pay = 'unpaid'">{{ t("rent.payTab") }}</button>
          </div>
        </div>

        <div class="space-y-1.5">
          <Label for="rent-deposit" class="flex items-center gap-1.5">{{ t("dep.field") }} <InfoHint :text="t('dep.fieldHint')" /></Label>
          <div class="flex gap-2">
            <Input id="rent-deposit" v-model="deposit" type="number" min="0" step="1" inputmode="decimal" class="h-10 w-28" @input="depositTouched = true" />
            <button type="button" :class="seg(depositMethod === 'cash')" :disabled="depositValue <= 0" @click="depositMethod = 'cash'">{{ t("dep.method.cash") }}</button>
            <button type="button" :class="seg(depositMethod === 'card')" :disabled="depositValue <= 0" @click="depositMethod = 'card'">{{ t("dep.method.card") }}</button>
          </div>
          <p class="text-xs text-muted-foreground">{{ depositValue > 0 ? t("dep.notRevenue") : t("dep.none") }}</p>
        </div>

        <div class="flex items-center justify-between rounded-md bg-brand-indigo px-4 py-3 text-white">
          <span class="text-sm">{{ mode === "open" ? t("rent.totalNowOpen") : t("common.total") }}</span>
          <span class="text-xl font-bold tabular-nums">{{ eur(total) }}</span>
        </div>
        <ul v-if="errors.length && clientId" class="space-y-0.5 text-xs text-destructive">
          <li v-for="e in errors" :key="e">{{ e }}</li>
        </ul>
      </div>

      <DialogFooter class="gap-2">
        <Button variant="outline" class="h-10" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button class="h-10" :disabled="errors.length > 0" @click="submit">{{ t("rent.create") }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
