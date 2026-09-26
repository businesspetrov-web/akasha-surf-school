<!-- app/components/site/SiteBookLesson.vue -->
<!-- Lesson booking wizard: base → sport → level → type/people/product → date & slot → participants
     → who you are → waiver → summary → mock payment → confirmation. Every rule is enforced again by
     createLessonBooking(); the wizard only offers what findSlots() says is free. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { ArrowRight, Baby, Clock3, Info, MapPin, Package as PackageIcon, User, UserPlus, Users } from "lucide-vue-next"
import type { BaseId, Booking, Level, LessonType, Participant, Product, SportId } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { findSlots, instructorsFor } from "@/lib/domain/availability"
import { createLessonBooking } from "@/lib/domain/bookings"
import { childrenOf, missingWaivers } from "@/lib/domain/clients"
import { creditAvailable } from "@/lib/domain/credits"
import { lessonQuote, PRODUCT_HOURS } from "@/lib/domain/pricing"
import { money } from "@/lib/domain/core"
import { bookableDates, fromPrice, lessonSportsAt, lessonTypeFor, maxSeats, packageHoursLeft, usablePackages } from "@/lib/domain/booking-flow"
import { fromMin, toMin } from "@/lib/time"

type StepId = "base" | "sport" | "level" | "options" | "when" | "participants" | "who" | "waiver" | "summary" | "pay"
interface Row {
  kind: "me" | "child" | "guest"
  childId: string | null
  name: string
  email: string
}

const props = defineProps<{ initialBase?: BaseId | null; initialSport?: SportId | null }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, eur, day, dateShort } = useI18n()
const db = computed(() => dbs.db)

const LEVELS: Level[] = ["beginner", "intermediate", "advanced"]
const PRODUCTS: Product[] = ["single", "pack4", "pack7"]
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// ---- State ----------------------------------------------------------------------------------------
const current = ref<StepId>("base")
const baseId = ref<BaseId | null>(null)
const sportId = ref<SportId | null>(null)
const level = ref<Level>("beginner")
const wantType = ref<LessonType>("individual")
const seats = ref(1)
const product = ref<Product>("single")
const packageId = ref<string | null>(null)
const date = ref<string | null>(null)
const start = ref<string | null>(null)
const pickInstructor = ref(false)
const instructorId = ref<string | null>(null)
const rows = ref<Row[]>([{ kind: "me", childId: null, name: "", email: "" }])
const useCredit = ref(false)
const signedUpHere = ref(false)
const waiverShown = ref(false)
const done = ref<Booking | null>(null)

// ---- Derived --------------------------------------------------------------------------------------
const client = computed(() => session.client)
const kids = computed(() => (client.value ? childrenOf(db.value, client.value.id) : []))
const base = computed(() => db.value.bases.find((b) => b.id === baseId.value))
const sport = computed(() => db.value.sports.find((s) => s.id === sportId.value))
const hasLevels = computed(() => sport.value?.flatPrice === undefined)
const type = computed<LessonType>(() => (sport.value ? lessonTypeFor(sport.value, wantType.value, seats.value) : "group"))
const seatMax = computed(() => (sport.value ? maxSeats(sport.value, type.value) : 1))
const dates = computed(() => bookableDates(db.value))
const packages = computed(() =>
  client.value && sportId.value ? usablePackages(db.value, client.value.id, { sportId: sportId.value, type: type.value }) : [],
)
const pkg = computed(() => packages.value.find((p) => p.id === packageId.value))
const instructors = computed(() => (baseId.value && sportId.value ? instructorsFor(db.value, baseId.value, sportId.value) : []))
const chosenInstructor = computed(() => (pickInstructor.value ? instructors.value.find((i) => i.id === instructorId.value) : undefined))

const slots = computed(() => {
  if (!baseId.value || !sportId.value || !date.value) return []
  if (pickInstructor.value && !instructorId.value) return []
  return findSlots(db.value, {
    baseId: baseId.value,
    sportId: sportId.value,
    level: level.value,
    type: type.value,
    seats: seats.value,
    date: date.value,
    instructorId: pickInstructor.value ? instructorId.value : null,
  })
})
const slot = computed(() => slots.value.find((s) => s.start === start.value && s.available))
const slotInstructor = computed(() => db.value.instructors.find((i) => i.id === slot.value?.instructorId))

const needsParticipants = computed(() => seats.value > 1 || kids.value.length > 0)

// Participants as the domain expects them ("me" resolves once the visitor has an account).
const participants = computed<Participant[]>(() =>
  rows.value.map((r, i) => {
    if (r.kind === "me" && client.value) {
      const c = client.value
      return { clientId: c.id, name: `${c.firstName} ${c.lastName}`, email: c.email, invited: false, registered: true }
    }
    if (r.kind === "child") {
      const c = kids.value.find((k) => k.id === r.childId)
      if (c) return { clientId: c.id, name: `${c.firstName} ${c.lastName}`, email: "", invited: false, registered: true }
    }
    if (r.kind === "me") return { clientId: null, name: t("wiz.me"), email: "", invited: false, registered: true }
    return { clientId: null, name: r.name.trim() || `${t("wiz.guest")} ${i + 1}`, email: r.email.trim(), invited: !!r.email.trim(), registered: false }
  }),
)
const registeredIds = computed(() => participants.value.map((p) => p.clientId).filter((x): x is string => !!x))
const missing = computed(() => missingWaivers(db.value, registeredIds.value))
const waiverIds = computed(() => {
  const ids = [...registeredIds.value]
  return ids.filter((id, i) => ids.indexOf(id) === i)
})

const quote = computed(() =>
  sportId.value
    ? lessonQuote(db.value, {
        sportId: sportId.value,
        level: level.value,
        type: type.value,
        product: product.value,
        seats: seats.value,
        instructorChosen: !!chosenInstructor.value,
        client: client.value,
      })
    : null,
)
const credit = computed(() => (client.value ? creditAvailable(db.value, client.value.id) : 0))
const creditUse = computed(() => (useCredit.value && !pkg.value && quote.value ? Math.min(credit.value, quote.value.total) : 0))
const net = computed(() => (pkg.value || !quote.value ? 0 : money(quote.value.total - creditUse.value)))

const steps = computed<StepId[]>(() => {
  const list: StepId[] = ["base", "sport"]
  if (hasLevels.value) list.push("level")
  list.push("options", "when")
  if (needsParticipants.value) list.push("participants")
  if (!client.value || signedUpHere.value) list.push("who")
  if (!client.value || waiverShown.value || missing.value.length > 0) list.push("waiver")
  list.push("summary")
  if (net.value > 0 || current.value === "pay") list.push("pay")
  return list
})
const index = computed(() => Math.max(0, steps.value.indexOf(current.value)))

// ---- Navigation -----------------------------------------------------------------------------------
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
  if (baseId.value !== id) {
    sportId.value = null
    start.value = null
    instructorId.value = null
  }
  baseId.value = id
  next()
}
function chooseSport(id: SportId): void {
  if (sportId.value !== id) {
    start.value = null
    instructorId.value = null
    pickInstructor.value = false
    packageId.value = null
    product.value = "single"
    seats.value = 1
    const s = db.value.sports.find((x) => x.id === id)
    wantType.value = s?.groupOnly ? "group" : "individual"
    level.value = client.value?.levels[id] ?? "beginner"
  }
  sportId.value = id
  next()
}
function chooseLevel(l: Level): void {
  level.value = l
  next()
}

// ---- Keep choices consistent ----------------------------------------------------------------------
watch(seatMax, (m) => {
  if (seats.value > m) seats.value = m
})
watch(seats, (n) => {
  const list = rows.value.slice(0, n)
  while (list.length < n) list.push({ kind: "guest", childId: null, name: "", email: "" })
  rows.value = list
})
// A package pays one hour at a time; the product choice is then irrelevant.
watch(packages, (list) => {
  if (packageId.value && !list.some((p) => p.id === packageId.value)) packageId.value = null
})
watch(slots, (list) => {
  if (start.value && !list.some((s) => s.start === start.value && s.available)) start.value = null
})
watch(dates, (list) => {
  if (!date.value || !list.includes(date.value)) date.value = list[0] ?? null
}, { immediate: true })
watch(pickInstructor, (on) => {
  if (!on) instructorId.value = null
})
watch(credit, (c) => {
  if (c <= 0) useCredit.value = false
})

// Deep links from the landing page: /book?base=perla&sport=surf
if (props.initialSport) {
  const s = db.value.sports.find((x) => x.id === props.initialSport && x.lesson)
  if (s) {
    const b = props.initialBase && s.bases.includes(props.initialBase) ? props.initialBase : s.bases.length === 1 ? s.bases[0]! : null
    if (b) {
      baseId.value = b
      sportId.value = s.id
      wantType.value = s.groupOnly ? "group" : "individual"
      level.value = client.value?.levels[s.id] ?? "beginner"
      current.value = s.flatPrice === undefined ? "level" : "options"
    }
  }
} else if (props.initialBase && db.value.bases.some((b) => b.id === props.initialBase)) {
  baseId.value = props.initialBase
  current.value = "sport"
}

// ---- Validation per step --------------------------------------------------------------------------
const participantsOk = computed(() =>
  rows.value.every((r) => (r.kind === "guest" ? !r.email.trim() || EMAIL.test(r.email.trim()) : r.kind === "me" || !!r.childId)),
)
const canNext = computed(() => {
  switch (current.value) {
    case "options":
      return seats.value >= 1 && seats.value <= seatMax.value
    case "when":
      return !!slot.value && (!pickInstructor.value || !!instructorId.value)
    case "participants":
      return participantsOk.value
    case "waiver":
      return !!client.value && missing.value.length === 0
    default:
      return true
  }
})

function rowUsed(kind: "me" | "child", id: string | null, except: number): boolean {
  return rows.value.some((r, i) => i !== except && r.kind === kind && (kind === "me" || r.childId === id))
}
function setRow(i: number, kind: Row["kind"], childId: string | null = null): void {
  const r = rows.value[i]
  if (!r) return
  r.kind = kind
  r.childId = childId
}

function onSignedUp(): void {
  signedUpHere.value = true
  // "Me" in the participants now resolves to the new profile.
  next()
}

// ---- Booking --------------------------------------------------------------------------------------
function book(channel: "card" | "apple_pay" | "google_pay" = "card"): void {
  const c = client.value
  if (!c || !baseId.value || !sportId.value || !date.value || !start.value) return
  const input = {
    clientId: c.id,
    baseId: baseId.value,
    sportId: sportId.value,
    level: level.value,
    type: type.value,
    seats: participants.value.length,
    date: date.value,
    start: start.value,
    product: pkg.value ? ("single" as Product) : product.value,
    instructorId: chosenInstructor.value?.id ?? null,
    participants: participants.value,
    packageId: pkg.value?.id ?? null,
    pay: "online" as const,
    channel,
    useCredit: creditUse.value > 0,
    source: "online" as const,
  }
  const res = run((d, actor) => createLessonBooking(d, actor, input), "wiz.bookedToast")
  if (res) {
    done.value = res
    scrollTop()
  } else if (current.value === "pay") {
    // Taken meanwhile or a rule said no: send the client back to pick another slot.
    goTo("when")
  }
}

function reset(): void {
  done.value = null
  current.value = "base"
  baseId.value = null
  sportId.value = null
  start.value = null
  packageId.value = null
  product.value = "single"
  seats.value = 1
  rows.value = [{ kind: "me", childId: null, name: "", email: "" }]
  pickInstructor.value = false
  useCredit.value = false
  signedUpHere.value = false
  waiverShown.value = false
  scrollTop()
}

// ---- Labels ---------------------------------------------------------------------------------------
function levelFrom(l: Level): number | null {
  const rs = db.value.prices.filter((p) => p.sportId === sportId.value && p.level === l)
  return rs.length ? Math.min(...rs.map((r) => r.single)) : null
}
function productUnit(p: Product): number {
  if (!sportId.value) return 0
  return lessonQuote(db.value, { sportId: sportId.value, level: level.value, type: type.value, product: p, seats: 1, instructorChosen: false }).unit
}
const titles = computed<Record<StepId, string>>(() => ({
  base: t("wiz.stepBase"),
  sport: t("wiz.stepSport"),
  level: t("wiz.stepLevel"),
  options: t("wiz.stepOptions"),
  when: t("wiz.stepWhen"),
  participants: t("wiz.stepParticipants"),
  who: t("wiz.stepWho"),
  waiver: t("wiz.stepWaiver"),
  summary: t("wiz.stepSummary"),
  pay: t("wiz.stepPay"),
}))
const hints = computed<Partial<Record<StepId, string>>>(() => ({
  base: t("wiz.hintBase"),
  level: t("wiz.hintLevel"),
  when: t("wiz.hintWhen"),
  participants: type.value === "group" ? t("wiz.hintParticipantsGroup") : t("wiz.hintParticipants"),
  who: t("wiz.hintWho"),
  waiver: t("wiz.hintWaiver"),
}))
const trail = computed(() => {
  const out: string[] = []
  if (base.value && current.value !== "base") out.push(L(base.value.name))
  if (sport.value && !["base", "sport"].includes(current.value)) out.push(L(sport.value.name))
  if (sport.value && hasLevels.value && steps.value.indexOf(current.value) > steps.value.indexOf("level")) out.push(t(`level.${level.value}`))
  if (steps.value.indexOf(current.value) > steps.value.indexOf("options")) out.push(`${t(`type.${type.value}`)} · ${t("wiz.peopleN", { n: seats.value })}`)
  if (slot.value && steps.value.indexOf(current.value) > steps.value.indexOf("when") && date.value) out.push(`${day(date.value)} ${start.value}`)
  return out
})
</script>

<template>
  <SiteBookingDone v-if="done" :booking="done" @again="reset" />

  <div v-else class="space-y-4">
    <div v-if="trail.length" class="flex flex-wrap gap-1.5">
      <span v-for="(x, i) in trail" :key="i" class="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">{{ x }}</span>
    </div>

    <SiteStepShell :index="index" :count="steps.length" :title="titles[current]" :hint="hints[current]" :can-back="index > 0" @back="back">
      <!-- 1. Base -->
      <div v-if="current === 'base'" class="grid gap-3 sm:grid-cols-2">
        <SiteChoice v-for="b in db.bases" :key="b.id" :selected="baseId === b.id" @select="chooseBase(b.id)">
          <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-indigo text-brand-sun"><MapPin class="size-5" /></span>
          <span class="min-w-0 flex-1 pr-6">
            <span class="block font-semibold">{{ L(b.name) }}</span>
            <span class="block text-xs text-muted-foreground">{{ L(b.beach) }} · {{ b.open }}–{{ b.close }}</span>
            <span class="mt-2 flex flex-wrap gap-1.5">
              <span v-for="s in lessonSportsAt(db, b.id)" :key="s.id" class="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium">
                <AppIcon :name="s.icon" class="size-3" />{{ L(s.name) }}
              </span>
            </span>
          </span>
        </SiteChoice>
      </div>

      <!-- 2. Sport -->
      <div v-else-if="current === 'sport' && baseId" class="grid gap-3 sm:grid-cols-2">
        <SiteChoice v-for="s in lessonSportsAt(db, baseId)" :key="s.id" :selected="sportId === s.id" @select="chooseSport(s.id)">
          <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-teal/15 text-brand-teal"><AppIcon :name="s.icon" class="size-5" /></span>
          <span class="min-w-0 flex-1 pr-6">
            <span class="block font-semibold">{{ L(s.name) }}</span>
            <span class="block text-xs text-muted-foreground">
              {{ t("wiz.duration", { min: s.durationMin }) }} · {{ t("home.from", { price: eur(fromPrice(db, s.id)) }) }}
            </span>
            <span class="mt-1.5 flex flex-wrap gap-1">
              <span v-if="s.groupOnly" class="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">{{ t("wiz.groupOnly") }}</span>
              <span v-if="s.kidsFriendly" class="rounded bg-brand-sun/30 px-1.5 py-0.5 text-[10px] font-semibold uppercase">{{ t("wiz.kidsOk") }}</span>
            </span>
          </span>
        </SiteChoice>
      </div>

      <!-- 3. Level -->
      <div v-else-if="current === 'level'" class="grid gap-3">
        <SiteChoice v-for="l in LEVELS" :key="l" :selected="level === l" @select="chooseLevel(l)">
          <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-sm font-bold">{{ LEVELS.indexOf(l) + 1 }}</span>
          <span class="min-w-0 flex-1 pr-6">
            <span class="flex flex-wrap items-center gap-2 font-semibold">
              {{ t(`level.${l}`) }}
              <span v-if="client && sportId && client.levels[sportId] === l" class="rounded bg-primary/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-primary">{{ t("wiz.yourLevel") }}</span>
            </span>
            <span class="block text-xs text-muted-foreground">{{ t(`wiz.levelDesc.${l}`) }}</span>
            <span v-if="levelFrom(l) !== null" class="mt-1 block text-xs font-medium text-primary">{{ t("home.from", { price: eur(levelFrom(l)) }) }}</span>
          </span>
        </SiteChoice>
      </div>

      <!-- 4. Type, people, product -->
      <div v-else-if="current === 'options' && sport" class="space-y-6">
        <div v-if="!sport.groupOnly" class="space-y-2">
          <p class="text-sm font-semibold">{{ t("wiz.lessonType") }}</p>
          <div class="grid gap-3 sm:grid-cols-2">
            <SiteChoice :selected="type === 'individual'" :disabled="seats > 2" @select="wantType = 'individual'">
              <User class="mt-0.5 size-5 shrink-0 text-primary" />
              <span class="pr-6">
                <span class="block font-semibold">{{ t("type.individual") }}</span>
                <span class="block text-xs text-muted-foreground">{{ t("wiz.individualDesc") }}</span>
              </span>
            </SiteChoice>
            <SiteChoice :selected="type === 'group'" @select="wantType = 'group'">
              <Users class="mt-0.5 size-5 shrink-0 text-primary" />
              <span class="pr-6">
                <span class="block font-semibold">{{ t("type.group") }}</span>
                <span class="block text-xs text-muted-foreground">{{ t("wiz.groupDesc", { max: sport.groupMax }) }}</span>
              </span>
            </SiteChoice>
          </div>
        </div>
        <p v-else class="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          <Info class="mt-0.5 size-4 shrink-0" />{{ t("wiz.groupOnlyNote", { max: sport.groupMax }) }}
        </p>

        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-semibold">{{ t("wiz.people") }}</p>
            <p class="text-xs text-muted-foreground">{{ t("wiz.peopleMax", { max: seatMax }) }}</p>
          </div>
          <SiteCounter v-model="seats" :min="1" :max="seatMax" :label="t('wiz.people')" />
        </div>
        <p v-if="type === 'individual' && seats === 2" class="-mt-3 text-xs text-muted-foreground">{{ t("wiz.threePlus") }}</p>

        <div class="space-y-2">
          <p class="text-sm font-semibold">{{ t("wiz.product") }}</p>
          <div class="grid gap-3">
            <SiteChoice v-for="p in packages" :key="p.id" :selected="packageId === p.id" class="border-brand-teal/60" @select="packageId = p.id">
              <PackageIcon class="mt-0.5 size-5 shrink-0 text-brand-teal" />
              <span class="pr-6">
                <span class="block font-semibold">{{ t("wiz.usePackage", { left: packageHoursLeft(p) }) }}</span>
                <span class="block text-xs text-muted-foreground">{{ t("wiz.packageValid", { until: dateShort(p.validUntil) }) }}</span>
              </span>
            </SiteChoice>
            <template v-for="p in PRODUCTS" :key="p">
              <SiteChoice
                v-if="p === 'single' || sport.flatPrice === undefined"
                :selected="!packageId && product === p"
                @select="packageId = null; product = p"
              >
                <span class="min-w-0 flex-1 pr-6">
                  <span class="block font-semibold">{{ t(`product.${p}`) }}</span>
                  <span class="block text-xs text-muted-foreground">
                    {{ p === "single" ? t("wiz.singleDesc", { min: sport.durationMin }) : t("wiz.packDesc", { h: PRODUCT_HOURS[p] }) }}
                  </span>
                </span>
                <span class="shrink-0 pr-6 text-right">
                  <span class="block text-base font-bold tabular-nums">{{ eur(productUnit(p)) }}</span>
                  <span class="block text-[11px] text-muted-foreground">{{ t("wiz.perPerson") }}</span>
                </span>
              </SiteChoice>
            </template>
          </div>
        </div>
      </div>

      <!-- 5. Date and slot -->
      <div v-else-if="current === 'when' && sport" class="space-y-5">
        <SiteDateStrip v-model="date" :dates="dates" :is-disabled="(d) => !!pkg && d > pkg.validUntil" />

        <div class="rounded-xl border bg-card p-3">
          <label class="flex cursor-pointer items-start gap-3 text-sm">
            <Checkbox v-model="pickInstructor" class="mt-0.5" />
            <span>
              <span class="block font-medium">{{ t("wiz.pickInstructor", { fee: eur(db.settings.instructorChoiceFee) }) }}</span>
              <span class="block text-xs text-muted-foreground">{{ t("wiz.pickInstructorHint") }}</span>
            </span>
          </label>
          <div v-if="pickInstructor" class="mt-3 flex flex-wrap gap-2">
            <button
              v-for="i in instructors"
              :key="i.id"
              type="button"
              class="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition hover:border-primary/60"
              :class="instructorId === i.id ? 'border-primary bg-primary/10 font-semibold text-primary' : ''"
              @click="instructorId = i.id"
            >
              <span class="size-2.5 rounded-full" :style="{ background: i.color }" />{{ i.name }}
            </button>
          </div>
        </div>

        <p v-if="pickInstructor && !instructorId" class="text-sm text-muted-foreground">{{ t("wiz.pickInstructorFirst") }}</p>
        <SiteSlotGrid v-else v-model="start" :slots="slots" :duration-min="sport.durationMin" :group="type === 'group'" />
        <p v-if="slot && !pickInstructor && slotInstructor" class="text-xs text-muted-foreground">{{ t("wiz.autoInstructor") }}</p>
      </div>

      <!-- 6. Participants -->
      <div v-else-if="current === 'participants'" class="space-y-3">
        <div v-for="(r, i) in rows" :key="i" class="space-y-3 rounded-xl border bg-card p-3">
          <p class="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ t("wiz.participantN", { n: i + 1 }) }}</p>
          <div class="flex flex-wrap gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40"
              :class="r.kind === 'me' ? 'border-primary bg-primary/10 font-semibold text-primary' : 'hover:border-primary/60'"
              :disabled="rowUsed('me', null, i)"
              @click="setRow(i, 'me')"
            >
              <User class="size-3.5" />{{ client ? `${client.firstName} (${t("wiz.meShort")})` : t("wiz.me") }}
            </button>
            <button
              v-for="k in kids"
              :key="k.id"
              type="button"
              class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40"
              :class="r.kind === 'child' && r.childId === k.id ? 'border-primary bg-primary/10 font-semibold text-primary' : 'hover:border-primary/60'"
              :disabled="rowUsed('child', k.id, i)"
              @click="setRow(i, 'child', k.id)"
            >
              <Baby class="size-3.5" />{{ k.firstName }}
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition"
              :class="r.kind === 'guest' ? 'border-primary bg-primary/10 font-semibold text-primary' : 'hover:border-primary/60'"
              @click="setRow(i, 'guest')"
            >
              <UserPlus class="size-3.5" />{{ t("wiz.otherPerson") }}
            </button>
          </div>
          <div v-if="r.kind === 'guest'" class="grid gap-2 sm:grid-cols-2">
            <Input v-model="r.name" :placeholder="t('wiz.guestName')" class="h-10" />
            <div>
              <Input v-model="r.email" type="email" :placeholder="t('wiz.guestEmail')" class="h-10" />
              <p v-if="r.email.trim() && !EMAIL.test(r.email.trim())" class="mt-1 text-xs text-destructive">{{ t("client.emailInvalid") }}</p>
            </div>
          </div>
        </div>
        <p class="text-xs text-muted-foreground">{{ t("wiz.organiserPays") }}</p>
        <p v-if="!client" class="text-xs text-muted-foreground">{{ t("wiz.kidsLoginHint") }}</p>
      </div>

      <!-- 7. Who you are -->
      <div v-else-if="current === 'who'">
        <div v-if="client" class="flex items-center gap-3 rounded-xl border bg-card p-4">
          <span class="flex size-10 items-center justify-center rounded-full bg-brand-teal text-sm font-bold text-white">{{ client.firstName[0] }}{{ client.lastName[0] }}</span>
          <div class="min-w-0">
            <p class="font-semibold">{{ client.firstName }} {{ client.lastName }}</p>
            <p class="truncate text-xs text-muted-foreground">{{ client.email }} · {{ client.phone }}</p>
          </div>
        </div>
        <SiteSignupForm v-else login-next="/book" @created="onSignedUp" />
      </div>

      <!-- 8. Waiver -->
      <div v-else-if="current === 'waiver'" class="space-y-3">
        <SiteWaiver v-for="id in waiverIds" :key="id" :client-id="id" />
        <p v-if="waiverIds.length === 0" class="text-sm text-muted-foreground">{{ t("wiz.noWaiverNeeded") }}</p>
      </div>

      <!-- 9. Summary -->
      <div v-else-if="current === 'summary' && sport && base && quote" class="space-y-4">
        <div class="overflow-hidden rounded-xl border bg-card">
          <div class="flex items-center gap-3 border-b bg-muted/40 px-4 py-3">
            <span class="flex size-10 items-center justify-center rounded-xl bg-brand-teal/15 text-brand-teal"><AppIcon :name="sport.icon" class="size-5" /></span>
            <div class="min-w-0">
              <p class="font-semibold">{{ L(sport.name) }} · {{ t(`level.${level}`) }}</p>
              <p class="text-xs text-muted-foreground">{{ t(`type.${type}`) }} · {{ t("wiz.peopleN", { n: seats }) }}</p>
            </div>
          </div>
          <dl class="divide-y text-sm">
            <div class="flex justify-between gap-4 px-4 py-2.5"><dt class="text-muted-foreground">{{ t("common.base") }}</dt><dd class="text-right font-medium">{{ L(base.name) }}</dd></div>
            <div class="flex justify-between gap-4 px-4 py-2.5">
              <dt class="text-muted-foreground">{{ t("common.date") }}</dt>
              <dd class="text-right font-medium">{{ date ? day(date) : "" }} · {{ start }}–{{ start ? fromMin(toMin(start) + sport.durationMin) : "" }}</dd>
            </div>
            <div class="flex justify-between gap-4 px-4 py-2.5">
              <dt class="text-muted-foreground">{{ t("common.instructor") }}</dt>
              <dd class="text-right font-medium">{{ chosenInstructor ? `${chosenInstructor.name} · ${t("wiz.subjectToConfirm")}` : t("wiz.autoAssigned") }}</dd>
            </div>
            <div class="flex justify-between gap-4 px-4 py-2.5">
              <dt class="text-muted-foreground">{{ t("mail.participants") }}</dt>
              <dd class="text-right font-medium">{{ participants.map((p) => p.name).join(", ") }}</dd>
            </div>
          </dl>
        </div>

        <div class="space-y-2 rounded-xl border bg-card p-4 text-sm">
          <template v-if="pkg">
            <div class="flex justify-between gap-4">
              <span>{{ t("wiz.fromPackage") }}</span><span class="font-medium">{{ t("wiz.hoursAfter", { left: packageHoursLeft(pkg) - 1 }) }}</span>
            </div>
            <div v-if="chosenInstructor" class="flex justify-between gap-4">
              <span class="text-muted-foreground">{{ t("wiz.instructorFee") }}</span><span class="tabular-nums">{{ eur(db.settings.instructorChoiceFee) }}</span>
            </div>
            <p v-if="chosenInstructor" class="text-xs text-muted-foreground">{{ t("wiz.feeToTab") }}</p>
          </template>
          <template v-else>
            <div class="flex justify-between gap-4">
              <span>{{ t(`product.${product}`) }} · {{ eur(quote.unit) }} × {{ quote.seats }}</span>
              <span class="tabular-nums">{{ eur(quote.subtotal) }}</span>
            </div>
            <div v-if="quote.instructorFee > 0" class="flex justify-between gap-4">
              <span class="text-muted-foreground">{{ t("wiz.instructorFee") }}</span><span class="tabular-nums">{{ eur(quote.instructorFee) }}</span>
            </div>
            <div v-if="client?.discount" class="flex justify-between gap-4 text-success">
              <span>{{ t("wiz.discount") }} ({{ client.discount.kind === "percent" ? `${client.discount.value}%` : eur(client.discount.value) }}<template v-if="client.discount.note"> · {{ client.discount.note }}</template>)</span>
              <span class="tabular-nums">−{{ eur(quote.discount) }}</span>
            </div>
            <div class="flex justify-between gap-4 border-t pt-2 font-semibold">
              <span>{{ t("common.total") }}</span><span class="tabular-nums">{{ eur(quote.total) }}</span>
            </div>
            <label v-if="credit > 0" class="flex cursor-pointer items-center gap-3 rounded-lg bg-rented/10 px-3 py-2.5">
              <Checkbox v-model="useCredit" />
              <span class="flex-1">{{ t("wiz.useCredit", { amount: eur(credit) }) }}</span>
              <span v-if="creditUse > 0" class="tabular-nums text-rented">−{{ eur(creditUse) }}</span>
            </label>
          </template>
          <div class="flex items-baseline justify-between gap-4 border-t pt-2">
            <span class="font-semibold">{{ t("wiz.toPayNow") }}</span>
            <span class="text-2xl font-extrabold tabular-nums">{{ eur(net) }}</span>
          </div>
        </div>

        <p class="flex items-start gap-2 text-xs text-muted-foreground">
          <Clock3 class="mt-0.5 size-3.5 shrink-0" />{{ t("wiz.policy", { hours: db.settings.cancelHours, until: dateShort(db.settings.seasonEnd) }) }}
        </p>
      </div>

      <!-- 10. Payment -->
      <div v-else-if="current === 'pay'">
        <SiteMockPayment :amount="net" :label="sport ? `${L(sport.name)} · ${date ? dateShort(date) : ''} ${start ?? ''}` : undefined" @paid="book" />
      </div>

      <template v-if="['options', 'when', 'participants', 'who', 'waiver', 'summary'].includes(current) && !(current === 'who' && !client)" #actions>
        <Button v-if="current !== 'summary'" class="h-12 w-full text-base font-semibold sm:w-auto sm:min-w-48" :disabled="!canNext" @click="next">
          {{ t("common.next") }}<ArrowRight class="size-4" />
        </Button>
        <Button v-else-if="net > 0" class="h-12 w-full text-base font-semibold sm:w-auto sm:min-w-48" @click="next">
          {{ t("wiz.toPayment", { amount: eur(net) }) }}<ArrowRight class="size-4" />
        </Button>
        <Button v-else class="h-12 w-full text-base font-semibold sm:w-auto sm:min-w-48" @click="book('card')">
          {{ t("wiz.confirmBooking") }}<ArrowRight class="size-4" />
        </Button>
      </template>
    </SiteStepShell>
  </div>
</template>
