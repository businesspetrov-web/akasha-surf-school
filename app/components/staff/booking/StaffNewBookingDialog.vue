<!-- app/components/staff/booking/StaffNewBookingDialog.vue -->
<!-- Reception's booking form (also opened from an empty cell of the day board, prefilled with base,
     date, start and instructor). Live availability + price; submit only when the slot is free.
     A board column is an operational placement, not the client's paid "chosen instructor" — that
     +fee option is a separate switch. -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue"
import { CircleCheck, CircleX, TriangleAlert, UserPlus } from "lucide-vue-next"
import type { Booking, BaseId, Level, LessonType, Product, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { findSlots, INDIVIDUAL_MAX, slotStarts } from "@/lib/domain/availability"
import { createLessonBooking, packageUsable, transferSession } from "@/lib/domain/bookings"
import { missingWaivers, signWaiver } from "@/lib/domain/clients"
import { creditAvailable } from "@/lib/domain/credits"
import { lessonQuote } from "@/lib/domain/pricing"
import { sessionBookings } from "@/lib/domain/schedule"
import { today } from "@/lib/domain/core"
import { cn } from "@/lib/utils"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import ClientPicker from "@/components/shared/ClientPicker.vue"
import StaffClientFormDialog from "@/components/staff/clients/StaffClientFormDialog.vue"

interface BookingPrefill {
  baseId?: BaseId
  date?: string
  start?: string
  instructorId?: string | null
  sportId?: SportId
  level?: Level
  type?: LessonType
  clientId?: string | null
}

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ prefill?: BookingPrefill | null }>()
const emit = defineEmits<{ created: [Booking] }>()

const dbs = useDb()
const me = useSession()
const run = useRun()
const { t, L, eur, day } = useI18n()

type ProductChoice = Product | "package"
const f = reactive({
  clientId: null as string | null,
  baseId: "perla" as BaseId,
  date: "",
  start: "",
  sportId: "surf" as SportId,
  level: "beginner" as Level,
  type: "individual" as LessonType,
  seats: 1,
  instructorId: "auto",
  clientChose: false,
  product: "single" as ProductChoice,
  packageId: null as string | null,
  pay: "unpaid" as "cash" | "unpaid",
  useCredit: false,
  source: "reception" as "reception" | "phone",
})
const newClientOpen = ref(false)
const levelTouched = ref(false)

const sports = computed(() =>
  dbs.db.sports.filter((s) => {
    if (!s.lesson || !s.bases.includes(f.baseId)) return false
    const inst = f.instructorId !== "auto" ? dbs.db.instructors.find((i) => i.id === f.instructorId) : undefined
    return !inst || inst.sports.includes(s.id)
  }),
)
const sport = computed(() => dbs.db.sports.find((s) => s.id === f.sportId))
const client = computed(() => (f.clientId ? dbs.db.clients.find((c) => c.id === f.clientId) : undefined))
const instructors = computed(() => dbs.db.instructors.filter((i) => i.active && i.baseIds.includes(f.baseId) && i.sports.includes(f.sportId)))
const starts = computed(() => (sport.value ? slotStarts(dbs.db, f.baseId, f.sportId) : []))
const maxSeats = computed(() => (f.type === "individual" ? INDIVIDUAL_MAX : (sport.value?.groupMax ?? 1)))

watch(open, (o) => {
  if (!o) return
  const p = props.prefill ?? {}
  const baseId = p.baseId ?? me.baseId
  const inst = p.instructorId ? dbs.db.instructors.find((i) => i.id === p.instructorId) : undefined
  const firstSport = dbs.db.sports.find((s) => s.lesson && s.bases.includes(baseId) && (!inst || inst.sports.includes(s.id)))
  Object.assign(f, {
    clientId: p.clientId ?? null,
    baseId,
    date: p.date ?? today(dbs.db),
    start: p.start ?? "",
    sportId: p.sportId ?? firstSport?.id ?? "surf",
    level: p.level ?? "beginner",
    type: p.type ?? "individual",
    seats: 1,
    instructorId: inst?.id ?? "auto",
    clientChose: false,
    product: "single",
    packageId: null,
    pay: "unpaid",
    useCredit: false,
    source: "reception",
  })
  levelTouched.value = !!p.level
  normalise()
})

function normalise(): void {
  const s = sport.value
  if (!s) return
  if (s.groupOnly) f.type = "group"
  if (f.seats > maxSeats.value) f.seats = maxSeats.value
  if (f.seats < 1) f.seats = 1
  if (f.start && !starts.value.includes(f.start)) f.start = starts.value.find((x) => x >= f.start) ?? ""
}
watch(() => [f.sportId, f.type], normalise)
watch(
  () => [f.clientId, f.sportId],
  () => {
    if (levelTouched.value) return
    const lv = client.value?.levels[f.sportId]
    const s = sport.value
    f.level = s && (s.id === "yoga" || s.id === "sup_yoga" || s.id === "swimming" || s.flatPrice) ? "beginner" : (lv ?? "beginner")
  },
)
watch(
  () => [f.clientId, f.sportId, f.type, f.date],
  () => {
    if (f.product === "package") {
      f.product = "single"
      f.packageId = null
    }
  },
)

const packages = computed(() =>
  f.clientId ? dbs.db.packages.filter((p) => p.clientId === f.clientId && packageUsable(dbs.db, p.id, { sportId: f.sportId, level: f.level, type: f.type, date: f.date }).ok) : [],
)
const slot = computed(() => {
  if (!sport.value || !f.start || !/^\d{4}-\d{2}-\d{2}$/.test(f.date)) return null
  return findSlots(dbs.db, {
    baseId: f.baseId,
    sportId: f.sportId,
    level: f.level,
    type: f.type,
    seats: f.seats,
    date: f.date,
    start: f.start,
    instructorId: f.instructorId === "auto" ? null : f.instructorId,
    staff: true,
  })[0] ?? null
})
const chosenFee = computed(() => f.clientChose && f.instructorId !== "auto")
const quote = computed(() =>
  f.product === "package" || !sport.value
    ? null
    : lessonQuote(dbs.db, { sportId: f.sportId, level: f.level, type: f.type, product: f.product, seats: f.seats, instructorChosen: chosenFee.value, client: client.value }),
)
const credit = computed(() => (f.clientId ? creditAvailable(dbs.db, f.clientId) : 0))
const missingWaiver = computed(() => (f.clientId ? missingWaivers(dbs.db, [f.clientId]).length > 0 : false))
const valid = computed(() => !!f.clientId && !!f.start && !!slot.value?.available && f.seats >= 1 && f.seats <= maxSeats.value && (f.product !== "package" || !!f.packageId))
const slotInstructor = computed(() => {
  const id = f.instructorId !== "auto" ? f.instructorId : slot.value?.instructorId
  return dbs.db.instructors.find((i) => i.id === id)?.name ?? "—"
})

function signNow(): void {
  const id = f.clientId
  if (!id) return
  run((db, actor) => signWaiver(db, actor, id, client.value?.lang ?? "bg"), "sc.waiverSigned")
}

function submit(): void {
  if (!valid.value || !f.clientId) return
  const wanted = f.instructorId === "auto" ? null : f.instructorId
  const chosen = chosenFee.value
  const input = {
    clientId: f.clientId,
    baseId: f.baseId,
    sportId: f.sportId,
    level: f.level,
    type: f.type,
    seats: f.seats,
    date: f.date,
    start: f.start,
    product: (f.product === "package" ? "single" : f.product) as Product,
    instructorId: chosen ? wanted : null,
    packageId: f.product === "package" ? f.packageId : null,
    pay: f.product === "package" ? ("unpaid" as const) : f.pay,
    useCredit: f.product !== "package" && f.useCredit,
    source: f.source,
  }
  const booking = run((db, actor) => {
    const r = createLessonBooking(db, actor, input)
    // Placed in a board column without the paid "chosen instructor" option: hand the new session
    // to that instructor (a plain transfer, no fee).
    if (!r.ok || !wanted || chosen) return r
    const s = db.sessions.find((x) => x.id === r.value.sessionId)
    if (s && s.instructorId !== wanted && sessionBookings(db, s.id).length === 1) transferSession(db, actor, s.id, wanted)
    return r
  }, "sc.booked")
  if (booking) {
    open.value = false
    emit("created", booking)
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ t("sc.book.title") }}</DialogTitle>
        <DialogDescription>{{ L(dbs.db.bases.find((b) => b.id === f.baseId)?.name) }} · {{ f.date ? day(f.date) : "" }}</DialogDescription>
      </DialogHeader>

      <form class="grid gap-4" @submit.prevent="submit">
        <!-- client -->
        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <Label>{{ t("common.client") }} *</Label>
            <Button type="button" size="xs" variant="ghost" @click="newClientOpen = true"><UserPlus />{{ t("sc.client.quickCreate") }}</Button>
          </div>
          <ClientPicker v-model="f.clientId" />
          <div v-if="missingWaiver" class="flex flex-wrap items-center gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
            <TriangleAlert class="size-3.5 text-warning" />
            <span>{{ t("sc.book.noWaiver") }}</span>
            <Button type="button" size="xs" variant="outline" class="ml-auto" @click="signNow">{{ t("sc.waiver.signNow") }}</Button>
          </div>
        </div>

        <!-- what -->
        <div class="grid gap-3 sm:grid-cols-4">
          <div class="space-y-1.5 sm:col-span-2">
            <Label>{{ t("common.sport") }}</Label>
            <Select v-model="f.sportId">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="s in sports" :key="s.id" :value="s.id">{{ L(s.name) }} · {{ s.durationMin }} {{ t("common.minutes") }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("common.level") }}</Label>
            <Select v-model="f.level" @update:model-value="levelTouched = true">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="l in ['beginner', 'intermediate', 'advanced']" :key="l" :value="l">{{ t(`level.${l}`) }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("sc.book.type") }}</Label>
            <Select v-model="f.type" :disabled="sport?.groupOnly">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="individual">{{ t("type.individual") }}</SelectItem>
                <SelectItem value="group">{{ t("type.group") }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <!-- when / who -->
        <div class="grid gap-3 sm:grid-cols-4">
          <div class="space-y-1.5">
            <Label for="nb-date">{{ t("common.date") }}</Label>
            <Input id="nb-date" v-model="f.date" type="date" />
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("common.time") }} *</Label>
            <Select v-model="f.start">
              <SelectTrigger><SelectValue :placeholder="t('sc.book.pickTime')" /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="s in starts" :key="s" :value="s">{{ s }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="space-y-1.5">
            <Label for="nb-seats">{{ t("sc.book.seats") }} <span class="text-muted-foreground">(≤ {{ maxSeats }})</span></Label>
            <Input id="nb-seats" v-model.number="f.seats" type="number" min="1" :max="maxSeats" />
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("common.instructor") }}</Label>
            <Select v-model="f.instructorId">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{{ t("sc.book.instructorAuto") }}</SelectItem>
                <SelectItem v-for="i in instructors" :key="i.id" :value="i.id">{{ i.name }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <label v-if="f.instructorId !== 'auto'" class="flex items-center gap-2 text-sm">
          <Switch v-model="f.clientChose" />
          <span>{{ t("sc.book.clientChose", { fee: eur(dbs.db.settings.instructorChoiceFee) }) }}</span>
        </label>

        <!-- availability -->
        <div
          v-if="slot"
          :class="cn('flex items-start gap-2 rounded-md border px-3 py-2 text-sm', slot.available ? 'border-success/30 bg-success/8 text-success' : 'border-destructive/30 bg-destructive/8 text-destructive')"
        >
          <component :is="slot.available ? CircleCheck : CircleX" class="mt-0.5 size-4 shrink-0" />
          <span v-if="slot.available">
            {{ t("sc.book.free", { instructor: slotInstructor }) }}
            <template v-if="slot.sessionId"> · {{ t("sc.book.joinsGroup", { left: slot.seatsLeft }) }}</template>
          </span>
          <span v-else>{{ t(slot.reason ?? "avail.unavailable") }}</span>
        </div>

        <!-- product & payment -->
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <Label>{{ t("sc.book.product") }}</Label>
            <Select v-model="f.product">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="single">{{ t("product.single") }}</SelectItem>
                <template v-if="!sport?.flatPrice">
                  <SelectItem value="pack4">{{ t("product.pack4") }}</SelectItem>
                  <SelectItem value="pack7">{{ t("product.pack7") }}</SelectItem>
                </template>
                <SelectItem v-if="packages.length" value="package">{{ t("sc.book.fromPackage") }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div v-if="f.product === 'package'" class="space-y-1.5">
            <Label>{{ t("sc.book.package") }} *</Label>
            <Select v-model="f.packageId">
              <SelectTrigger><SelectValue :placeholder="t('sc.book.pickPackage')" /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="p in packages" :key="p.id" :value="p.id">
                  {{ t("sc.pkg.label", { used: p.usedHours, hours: p.hours, until: p.validUntil.slice(8, 10) + "." + p.validUntil.slice(5, 7) }) }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div v-else class="space-y-1.5">
            <Label>{{ t("sc.book.payment") }}</Label>
            <div class="grid grid-cols-2 gap-1.5">
              <button
                v-for="p in ['cash', 'unpaid'] as const"
                :key="p"
                type="button"
                :class="cn('rounded-md border px-2 py-1.5 text-sm transition-colors', f.pay === p ? 'border-primary bg-primary/8 font-semibold text-primary' : 'hover:bg-accent')"
                @click="f.pay = p"
              >
                {{ t(`sc.book.pay.${p}`) }}
              </button>
            </div>
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("sc.book.source") }}</Label>
            <div class="grid grid-cols-2 gap-1.5">
              <button
                v-for="s in ['reception', 'phone'] as const"
                :key="s"
                type="button"
                :class="cn('rounded-md border px-2 py-1.5 text-sm transition-colors', f.source === s ? 'border-primary bg-primary/8 font-semibold text-primary' : 'hover:bg-accent')"
                @click="f.source = s"
              >
                {{ t(`sc.source.${s}`) }}
              </button>
            </div>
          </div>
          <label v-if="credit > 0 && f.product !== 'package'" class="flex items-center gap-2 self-end pb-2 text-sm">
            <Checkbox v-model="f.useCredit" />
            {{ t("sc.book.useCredit", { amount: eur(credit) }) }}
          </label>
        </div>

        <!-- price -->
        <div v-if="quote" class="rounded-md bg-muted/60 px-3 py-2 text-sm">
          <div class="flex justify-between"><span class="text-muted-foreground">{{ t("sc.book.unit", { seats: quote.seats }) }}</span><span class="tabular-nums">{{ eur(quote.unit) }} × {{ quote.seats }}</span></div>
          <div v-if="quote.instructorFee" class="flex justify-between"><span class="text-muted-foreground">{{ t("sc.book.instructorFee") }}</span><span class="tabular-nums">+{{ eur(quote.instructorFee) }}</span></div>
          <div v-if="quote.discount" class="flex justify-between"><span class="text-muted-foreground">{{ t("sc.book.discount") }}</span><span class="tabular-nums text-success">−{{ eur(quote.discount) }}</span></div>
          <div class="mt-1 flex justify-between border-t pt-1 font-semibold"><span>{{ t("common.total") }}</span><span class="tabular-nums">{{ eur(quote.total) }}</span></div>
        </div>
        <p v-else-if="f.product === 'package'" class="rounded-md bg-muted/60 px-3 py-2 text-sm">{{ t("sc.book.packageFree") }}</p>

        <DialogFooter class="gap-2">
          <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!valid">{{ t("sc.book.submit") }}</Button>
        </DialogFooter>
      </form>
      <StaffClientFormDialog v-model:open="newClientOpen" @saved="(c) => (f.clientId = c.id)" />
    </DialogScrollContent>
  </Dialog>
</template>
