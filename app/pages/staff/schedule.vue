<!-- app/pages/staff/schedule.vue -->
<!-- The day board — the heart of reception. Columns = instructors of the base, rows = hours; click a
     session for details and actions, an empty cell to book, "Block time" to close slots. On a phone
     it switches to a per-instructor agenda. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { Ban, CalendarPlus, ChevronLeft, ChevronRight } from "lucide-vue-next"
import type { BaseId, Booking, Level, LessonType, SlotBlock, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { nowHm, today } from "@/lib/domain/core"
import { SPORT_COLOR, dayBoard, seesMoney } from "@/lib/domain/schedule"
import { addDays, fromMin, toMin } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import PageHeader from "@/components/app/PageHeader.vue"
import AppIcon from "@/components/shared/AppIcon.vue"
import ScheduleBoard from "@/components/staff/schedule/ScheduleBoard.vue"
import ScheduleAgenda from "@/components/staff/schedule/ScheduleAgenda.vue"
import EquipmentStrip from "@/components/staff/schedule/EquipmentStrip.vue"
import SessionSheet from "@/components/staff/schedule/SessionSheet.vue"
import SlotBlockDialog from "@/components/staff/schedule/SlotBlockDialog.vue"
import StaffNewBookingDialog from "@/components/staff/booking/StaffNewBookingDialog.vue"
import BookingDetailSheet from "@/components/staff/booking/BookingDetailSheet.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const me = useSession()
const route = useRoute()
const router = useRouter()
const { t, L, day } = useI18n()

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)
const date = ref(isDate(route.query.date) ? route.query.date : today(dbs.db))
if (typeof route.query.base === "string" && me.role !== "reception" && dbs.db.bases.some((b) => b.id === route.query.base)) me.baseId = route.query.base as BaseId
watch(date, (d) => {
  if (isDate(d)) router.replace({ query: { ...route.query, date: d, session: undefined } })
})

const board = computed(() => dayBoard(dbs.db, me.baseId, isDate(date.value) ? date.value : today(dbs.db)))
const isToday = computed(() => board.value.date === today(dbs.db))
const nowMin = computed(() => (isToday.value ? toMin(nowHm(dbs.db)) : null))
const canBook = computed(() => seesMoney(me.role))
const base = computed(() => dbs.db.bases.find((b) => b.id === me.baseId))

// equipment strip hour: the current hour today, 10:00 otherwise
const hour = ref("10:00")
watch(
  [() => board.value.date, () => me.baseId],
  () => {
    const hrs = board.value.hours
    const cur = nowMin.value !== null ? fromMin(Math.floor(nowMin.value / 60) * 60) : "10:00"
    hour.value = hrs.includes(cur) ? cur : (hrs.includes("10:00") ? "10:00" : (hrs[0] ?? "09:00"))
  },
  { immediate: true },
)

const totals = computed(() => {
  const sessions = board.value.columns.flatMap((c) => c.sessions)
  return { sessions: sessions.length, people: sessions.reduce((n, s) => n + s.seats, 0) }
})
const sportsToday = computed(() => {
  const ids = new Set(board.value.columns.flatMap((c) => c.sessions.map((s) => s.session.sportId)))
  return dbs.db.sports.filter((s) => ids.has(s.id))
})

// sheets & dialogs
const sessionId = ref<string | null>(typeof route.query.session === "string" ? route.query.session : null)
const sessionOpen = ref(!!sessionId.value)
function openSession(id: string): void {
  sessionId.value = id
  sessionOpen.value = true
}
const bookingId = ref<string | null>(null)
const bookingOpen = ref(false)
function openBooking(id: string): void {
  bookingId.value = id
  bookingOpen.value = true
}

const newOpen = ref(false)
const prefill = ref<{ baseId?: BaseId; date?: string; start?: string; instructorId?: string | null; sportId?: SportId; level?: Level; type?: LessonType } | null>(null)
function newAt(p: { instructorId: string; start: string }): void {
  prefill.value = { baseId: me.baseId, date: board.value.date, start: p.start || undefined, instructorId: p.instructorId }
  newOpen.value = true
}
function newBooking(): void {
  prefill.value = { baseId: me.baseId, date: board.value.date }
  newOpen.value = true
}
function addToSession(id: string): void {
  const s = dbs.db.sessions.find((x) => x.id === id)
  if (!s) return
  prefill.value = { baseId: s.baseId, date: s.date, start: s.start, instructorId: s.instructorId, sportId: s.sportId, level: s.level, type: s.type }
  sessionOpen.value = false
  newOpen.value = true
}
function created(b: Booking): void {
  if (b.date !== board.value.date) date.value = b.date
}

const blockOpen = ref(false)
const block = ref<SlotBlock | null>(null)
function newBlock(): void {
  block.value = null
  blockOpen.value = true
}
function openBlock(b: SlotBlock): void {
  block.value = b
  blockOpen.value = true
}
</script>

<template>
  <div class="space-y-4">
    <PageHeader :title="t('sc.schedule.title')" :description="`${L(base?.name)} · ${day(board.date, { weekday: 'long', day: 'numeric', month: 'long' })}`">
      <template #actions>
        <Button v-if="canBook" variant="outline" @click="newBlock"><Ban />{{ t("sc.block.title") }}</Button>
        <Button v-if="canBook" @click="newBooking"><CalendarPlus />{{ t("sc.book.title") }}</Button>
      </template>
    </PageHeader>

    <!-- toolbar -->
    <div class="flex flex-wrap items-center gap-2">
      <div class="flex items-center gap-1">
        <Button variant="outline" size="icon-lg" :aria-label="t('sc.prevDay')" @click="date = addDays(board.date, -1)"><ChevronLeft /></Button>
        <Input v-model="date" type="date" class="w-[150px]" :aria-label="t('common.date')" />
        <Button variant="outline" size="icon-lg" :aria-label="t('sc.nextDay')" @click="date = addDays(board.date, 1)"><ChevronRight /></Button>
        <Button variant="ghost" size="lg" :disabled="isToday" @click="date = today(dbs.db)">{{ t("common.today") }}</Button>
      </div>
      <p class="text-sm text-muted-foreground">{{ t("sc.schedule.summary", { n: totals.sessions, p: totals.people }) }}</p>
      <div class="ml-auto hidden flex-wrap items-center gap-x-3 gap-y-1 lg:flex">
        <span v-for="s in sportsToday" :key="s.id" class="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <span class="size-2.5 rounded-sm" :style="{ background: SPORT_COLOR[s.id] }" /><AppIcon :name="s.icon" class="size-3" />{{ L(s.name) }}
        </span>
      </div>
    </div>

    <EquipmentStrip v-model:hour="hour" :base-id="me.baseId" :date="board.date" :hours="board.hours" />

    <div class="hidden md:block">
      <ScheduleBoard :board="board" :now-min="nowMin" :can-book="canBook" :role="me.role" :my-instructor-id="me.instructorId" @open-session="openSession" @new-at="newAt" @open-block="openBlock" />
    </div>
    <div class="md:hidden">
      <ScheduleAgenda :board="board" :can-book="canBook" :role="me.role" :my-instructor-id="me.instructorId" @open-session="openSession" @new-at="newAt" @open-block="openBlock" />
    </div>

    <SessionSheet v-model:open="sessionOpen" :session-id="sessionId" @add-booking="addToSession" />
    <BookingDetailSheet v-model:open="bookingOpen" :booking-id="bookingId" />
    <StaffNewBookingDialog v-if="canBook" v-model:open="newOpen" :prefill="prefill" @created="created" />
    <SlotBlockDialog v-model:open="blockOpen" :base-id="me.baseId" :date="board.date" :block="block" @open-booking="openBooking" />
  </div>
</template>
