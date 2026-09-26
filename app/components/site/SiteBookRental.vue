<!-- app/components/site/SiteBookRental.vue -->
<!-- Rental wizard: base → sport → board tier → date & start → duration, quantity, insurance → who
     you are → waiver → summary → mock payment → confirmation (createRental). No instructor.
     Open-ended rentals are on site only. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { ArrowRight, Info, MapPin, ShieldCheck } from "lucide-vue-next"
import type { BaseId, Booking, Level, SportId } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { createRental } from "@/lib/domain/bookings"
import { hasWaiver } from "@/lib/domain/clients"
import { tierFor } from "@/lib/domain/core"
import { rentalUnit } from "@/lib/domain/pricing"
import { bookableDates, maxRentalHours, rentalDuration, rentalMaxQty, rentalQuote, rentalSportsAt, rentalStarts } from "@/lib/domain/booking-flow"
import { fromMin, toMin } from "@/lib/time"

type StepId = "base" | "sport" | "tier" | "when" | "details" | "who" | "waiver" | "summary" | "pay"

const props = defineProps<{ initialBase?: BaseId | null; initialSport?: SportId | null }>()
const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, eur, day, dateShort } = useI18n()
const db = computed(() => dbs.db)

const current = ref<StepId>("base")
const baseId = ref<BaseId | null>(null)
const sportId = ref<SportId | null>(null)
const level = ref<Level>("beginner")
const date = ref<string | null>(null)
const start = ref<string | null>(null)
const mode = ref<"hours" | "day">("hours")
const hours = ref(1)
const qty = ref(1)
const insurance = ref(true)
const signedUpHere = ref(false)
const waiverShown = ref(false)
const done = ref<Booking | null>(null)

const client = computed(() => session.client)
const base = computed(() => db.value.bases.find((b) => b.id === baseId.value))
const sport = computed(() => db.value.sports.find((s) => s.id === sportId.value))
const dates = computed(() => bookableDates(db.value))
const starts = computed(() => (baseId.value && date.value ? rentalStarts(db.value, baseId.value, date.value) : []))
const maxHours = computed(() => (baseId.value && start.value ? maxRentalHours(db.value, baseId.value, start.value) : 1))
const durationMin = computed(() => (baseId.value && start.value ? rentalDuration(db.value, baseId.value, start.value, mode.value, hours.value) : 60))
const freeQty = computed(() =>
  baseId.value && sportId.value && date.value && start.value
    ? rentalMaxQty(db.value, { baseId: baseId.value, sportId: sportId.value, level: level.value, date: date.value, start: start.value, durationMin: durationMin.value })
    : 0,
)
const quote = computed(() =>
  sportId.value ? rentalQuote(db.value, { sportId: sportId.value, level: level.value, qty: qty.value, mode: mode.value, hours: hours.value, insurance: insurance.value }) : null,
)
const missingWaiver = computed(() => !!client.value && !hasWaiver(db.value, client.value.id))

const steps = computed<StepId[]>(() => {
  const list: StepId[] = ["base", "sport"]
  if (sport.value?.tiered) list.push("tier")
  list.push("when", "details")
  if (!client.value || signedUpHere.value) list.push("who")
  if (!client.value || waiverShown.value || missingWaiver.value) list.push("waiver")
  list.push("summary", "pay")
  return list
})
const index = computed(() => Math.max(0, steps.value.indexOf(current.value)))

function scrollTop(): void {
  if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" })
}
function goTo(s: StepId): void {
  if (s === "waiver") waiverShown.value = true
  current.value = s
  scrollTop()
}
function next(): void {
  const s = steps.value[index.value + 1]
  if (s) goTo(s)
}
function back(): void {
  const s = steps.value[index.value - 1]
  if (s) goTo(s)
}

function chooseBase(id: BaseId): void {
  if (baseId.value !== id) sportId.value = null
  baseId.value = id
  next()
}
function chooseSport(id: SportId): void {
  if (sportId.value !== id) {
    qty.value = 1
    const lv = client.value?.levels[id]
    level.value = lv && lv !== "beginner" ? "advanced" : "beginner"
  }
  sportId.value = id
  next()
}
function chooseTier(l: Level): void {
  level.value = l
  next()
}

watch(dates, (list) => {
  if (!date.value || !list.includes(date.value)) date.value = list[0] ?? null
}, { immediate: true })
watch(starts, (list) => {
  if (start.value && !list.includes(start.value)) start.value = null
})
watch(maxHours, (m) => {
  if (hours.value > m) hours.value = Math.max(1, m)
})
watch(freeQty, (m) => {
  if (qty.value > m) qty.value = Math.max(1, m)
})

if (props.initialSport) {
  const s = db.value.sports.find((x) => x.id === props.initialSport && x.rental)
  const b = s && (props.initialBase && s.bases.includes(props.initialBase) ? props.initialBase : s.bases.length === 1 ? s.bases[0]! : null)
  if (s && b) {
    baseId.value = b
    sportId.value = s.id
    current.value = s.tiered ? "tier" : "when"
  }
} else if (props.initialBase && db.value.bases.some((b) => b.id === props.initialBase)) {
  baseId.value = props.initialBase
  current.value = "sport"
}

const canNext = computed(() => {
  switch (current.value) {
    case "when":
      return !!start.value
    case "details":
      return freeQty.value >= qty.value && qty.value >= 1 && (mode.value === "day" || (hours.value >= 1 && hours.value <= maxHours.value))
    case "waiver":
      return !!client.value && !missingWaiver.value
    default:
      return true
  }
})

function tierPrice(l: Level): { hour: number; day: number } {
  const s = sport.value
  if (!s) return { hour: 0, day: 0 }
  return s.equipment.reduce(
    (acc, kind) => {
      const u = rentalUnit(db.value, kind, tierFor(kind, l, s))
      return { hour: acc.hour + u.hour, day: acc.day + u.day }
    },
    { hour: 0, day: 0 },
  )
}

function onSignedUp(): void {
  signedUpHere.value = true
  next()
}

function book(channel: "card" | "apple_pay" | "google_pay"): void {
  const c = client.value
  if (!c || !baseId.value || !sportId.value || !date.value || !start.value) return
  const input = {
    clientId: c.id,
    baseId: baseId.value,
    sportId: sportId.value,
    level: level.value,
    qty: qty.value,
    date: date.value,
    start: start.value,
    mode: mode.value,
    hours: mode.value === "hours" ? hours.value : 0,
    insurance: insurance.value,
    pay: "online" as const,
    channel,
  }
  const res = run((d, actor) => createRental(d, actor, input), "wiz.rentedToast")
  if (res) {
    done.value = res
    scrollTop()
  } else {
    goTo("when")
  }
}

function reset(): void {
  done.value = null
  current.value = "base"
  baseId.value = null
  sportId.value = null
  start.value = null
  qty.value = 1
  hours.value = 1
  mode.value = "hours"
  insurance.value = true
  signedUpHere.value = false
  waiverShown.value = false
  scrollTop()
}

const titles = computed<Record<StepId, string>>(() => ({
  base: t("wiz.stepBase"),
  sport: t("wiz.stepRentSport"),
  tier: t("wiz.stepTier"),
  when: t("wiz.stepRentWhen"),
  details: t("wiz.stepRentDetails"),
  who: t("wiz.stepWho"),
  waiver: t("wiz.stepWaiver"),
  summary: t("wiz.stepSummary"),
  pay: t("wiz.stepPay"),
}))
const hints = computed<Partial<Record<StepId, string>>>(() => ({
  base: t("wiz.hintBase"),
  tier: t("wiz.hintTier"),
  when: t("wiz.hintRentWhen"),
  who: t("wiz.hintWho"),
  waiver: t("wiz.hintWaiver"),
}))
const endTime = computed(() => (start.value ? fromMin(toMin(start.value) + durationMin.value) : ""))
</script>

<template>
  <SiteBookingDone v-if="done" :booking="done" @again="reset" />

  <SiteStepShell v-else :index="index" :count="steps.length" :title="titles[current]" :hint="hints[current]" :can-back="index > 0" @back="back">
    <!-- Base -->
    <div v-if="current === 'base'" class="grid gap-3 sm:grid-cols-2">
      <SiteChoice v-for="b in db.bases" :key="b.id" :selected="baseId === b.id" @select="chooseBase(b.id)">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-indigo text-brand-sun"><MapPin class="size-5" /></span>
        <span class="min-w-0 flex-1 pr-6">
          <span class="block font-semibold">{{ L(b.name) }}</span>
          <span class="block text-xs text-muted-foreground">{{ L(b.beach) }} · {{ b.open }}–{{ b.close }}</span>
          <span class="mt-2 flex flex-wrap gap-1.5">
            <span v-for="s in rentalSportsAt(db, b.id)" :key="s.id" class="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium">
              <AppIcon :name="s.icon" class="size-3" />{{ L(s.name) }}
            </span>
          </span>
        </span>
      </SiteChoice>
    </div>

    <!-- Sport -->
    <div v-else-if="current === 'sport' && baseId" class="grid gap-3 sm:grid-cols-2">
      <SiteChoice v-for="s in rentalSportsAt(db, baseId)" :key="s.id" :selected="sportId === s.id" @select="chooseSport(s.id)">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-teal/15 text-brand-teal"><AppIcon :name="s.icon" class="size-5" /></span>
        <span class="min-w-0 flex-1 pr-6">
          <span class="block font-semibold">{{ L(s.name) }}</span>
          <span class="block text-xs text-muted-foreground">{{ s.equipment.map((k) => t(`equip.${k}`)).join(" + ") }}</span>
        </span>
      </SiteChoice>
    </div>

    <!-- Board tier -->
    <div v-else-if="current === 'tier' && sport" class="grid gap-3">
      <SiteChoice v-for="l in (['beginner', 'advanced'] as Level[])" :key="l" :selected="level === l" @select="chooseTier(l)">
        <span class="min-w-0 flex-1 pr-6">
          <span class="block font-semibold">{{ t(`wiz.tier.${l}`) }}</span>
          <span class="block text-xs text-muted-foreground">{{ t(`wiz.tierDesc.${l}`) }}</span>
        </span>
        <span class="shrink-0 pr-6 text-right">
          <span class="block font-bold tabular-nums">{{ eur(tierPrice(l).hour) }}<span class="text-xs font-medium text-muted-foreground"> / {{ t("common.hours") }}</span></span>
          <span class="block text-[11px] text-muted-foreground">{{ eur(tierPrice(l).day) }} {{ t("common.perDay") }}</span>
        </span>
      </SiteChoice>
    </div>

    <!-- Date and start -->
    <div v-else-if="current === 'when'" class="space-y-5">
      <SiteDateStrip v-model="date" :dates="dates" />
      <p v-if="starts.length === 0" class="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">{{ t("wiz.noStarts") }}</p>
      <div v-else class="grid grid-cols-3 gap-2 sm:grid-cols-5">
        <button
          v-for="s in starts"
          :key="s"
          type="button"
          class="h-12 rounded-xl border bg-card text-base font-bold tabular-nums transition hover:border-primary/60"
          :class="start === s ? 'border-primary bg-primary/5 ring-1 ring-primary' : ''"
          @click="start = s"
        >
          {{ s }}
        </button>
      </div>
      <p class="flex items-start gap-2 text-xs text-muted-foreground"><Info class="mt-0.5 size-3.5 shrink-0" />{{ t("wiz.openOnSite") }}</p>
    </div>

    <!-- Duration, quantity, insurance -->
    <div v-else-if="current === 'details' && sport && base" class="space-y-6">
      <div class="grid grid-cols-2 gap-3">
        <SiteChoice :selected="mode === 'hours'" @select="mode = 'hours'">
          <span class="pr-6"><span class="block font-semibold">{{ t("wiz.byHours") }}</span><span class="block text-xs text-muted-foreground">{{ eur(tierPrice(level).hour) }} / {{ t("common.hours") }}</span></span>
        </SiteChoice>
        <SiteChoice :selected="mode === 'day'" @select="mode = 'day'">
          <span class="pr-6"><span class="block font-semibold">{{ t("wiz.fullDay") }}</span><span class="block text-xs text-muted-foreground">{{ t("wiz.untilClose", { close: base.close }) }}</span></span>
        </SiteChoice>
      </div>
      <div v-if="mode === 'hours'" class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-sm font-semibold">{{ t("wiz.hours") }}</p>
          <p class="text-xs text-muted-foreground">{{ start }} – {{ endTime }}</p>
        </div>
        <SiteCounter v-model="hours" :min="1" :max="Math.max(1, maxHours)" :label="t('wiz.hours')" />
      </div>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-sm font-semibold">{{ t("wiz.qty") }}</p>
          <p class="text-xs" :class="freeQty === 0 ? 'text-destructive' : 'text-muted-foreground'">{{ t("wiz.freeQty", { n: freeQty }) }}</p>
        </div>
        <SiteCounter v-model="qty" :min="1" :max="Math.max(1, freeQty)" :label="t('wiz.qty')" />
      </div>
      <label class="flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-3 text-sm">
        <Checkbox v-model="insurance" class="mt-0.5" />
        <span>
          <span class="flex items-center gap-1.5 font-medium"><ShieldCheck class="size-4 text-brand-teal" />{{ t("wiz.insurance", { fee: eur(db.settings.rentalInsuranceFee) }) }}</span>
          <span class="block text-xs text-muted-foreground">{{ insurance ? t("wiz.insuranceOn") : t("wiz.insuranceOff") }}</span>
        </span>
      </label>
    </div>

    <!-- Who -->
    <div v-else-if="current === 'who'">
      <div v-if="client" class="flex items-center gap-3 rounded-xl border bg-card p-4">
        <span class="flex size-10 items-center justify-center rounded-full bg-brand-teal text-sm font-bold text-white">{{ client.firstName[0] }}{{ client.lastName[0] }}</span>
        <div class="min-w-0">
          <p class="font-semibold">{{ client.firstName }} {{ client.lastName }}</p>
          <p class="truncate text-xs text-muted-foreground">{{ client.email }}</p>
        </div>
      </div>
      <SiteSignupForm v-else login-next="/book?kind=rental" @created="onSignedUp" />
    </div>

    <!-- Waiver -->
    <div v-else-if="current === 'waiver' && client">
      <SiteWaiver :client-id="client.id" />
    </div>

    <!-- Summary -->
    <div v-else-if="current === 'summary' && sport && base && quote" class="space-y-4">
      <div class="overflow-hidden rounded-xl border bg-card">
        <div class="flex items-center gap-3 border-b bg-muted/40 px-4 py-3">
          <span class="flex size-10 items-center justify-center rounded-xl bg-brand-teal/15 text-brand-teal"><AppIcon :name="sport.icon" class="size-5" /></span>
          <div class="min-w-0">
            <p class="font-semibold">{{ t("wiz.rentalOf", { sport: L(sport.name) }) }} × {{ qty }}</p>
            <p class="text-xs text-muted-foreground">{{ sport.tiered ? t(`wiz.tier.${level}`) : sport.equipment.map((k) => t(`equip.${k}`)).join(" + ") }}</p>
          </div>
        </div>
        <dl class="divide-y text-sm">
          <div class="flex justify-between gap-4 px-4 py-2.5"><dt class="text-muted-foreground">{{ t("common.base") }}</dt><dd class="text-right font-medium">{{ L(base.name) }}</dd></div>
          <div class="flex justify-between gap-4 px-4 py-2.5"><dt class="text-muted-foreground">{{ t("common.date") }}</dt><dd class="text-right font-medium">{{ date ? day(date) : "" }} · {{ start }}–{{ endTime }}</dd></div>
          <div class="flex justify-between gap-4 px-4 py-2.5"><dt class="text-muted-foreground">{{ t("wiz.duration2") }}</dt><dd class="text-right font-medium">{{ mode === "day" ? t("wiz.fullDay") : t("wiz.hoursN", { n: hours }) }}</dd></div>
        </dl>
      </div>
      <div class="space-y-2 rounded-xl border bg-card p-4 text-sm">
        <div class="flex justify-between gap-4"><span>{{ t("wiz.rentalLine", { qty }) }}</span><span class="tabular-nums">{{ eur(quote.rental) }}</span></div>
        <div class="flex justify-between gap-4">
          <span class="text-muted-foreground">{{ t("wiz.insuranceLine", { qty }) }}</span>
          <span class="tabular-nums">{{ insurance ? eur(quote.insurance) : t("wiz.notTaken") }}</span>
        </div>
        <div class="flex items-baseline justify-between gap-4 border-t pt-2">
          <span class="font-semibold">{{ t("wiz.toPayNow") }}</span><span class="text-2xl font-extrabold tabular-nums">{{ eur(quote.total) }}</span>
        </div>
      </div>
      <p class="text-xs text-muted-foreground">{{ t("wiz.rentalPolicy", { hours: db.settings.cancelHours, until: dateShort(db.settings.seasonEnd) }) }}</p>
    </div>

    <!-- Payment -->
    <div v-else-if="current === 'pay' && quote">
      <SiteMockPayment :amount="quote.total" :label="sport ? `${t('wiz.rentalOf', { sport: L(sport.name) })} · ${date ? dateShort(date) : ''} ${start ?? ''}` : undefined" @paid="book" />
    </div>

    <template v-if="['when', 'details', 'who', 'waiver', 'summary'].includes(current) && !(current === 'who' && !client)" #actions>
      <Button class="h-12 w-full text-base font-semibold sm:w-auto sm:min-w-48" :disabled="!canNext" @click="next">
        {{ current === "summary" && quote ? t("wiz.toPayment", { amount: eur(quote.total) }) : t("common.next") }}<ArrowRight class="size-4" />
      </Button>
    </template>
  </SiteStepShell>
</template>
