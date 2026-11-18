<!-- app/pages/staff/index.vue -->
<!-- Staff dashboard for the current base and the demo day: KPI tiles (money tiles only for
     reception/manager), next lessons, alerts, instructor load; instructors get "my lessons today"
     with participants, levels and notes instead of the money and alerts. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Activity, CalendarClock, CalendarPlus, CalendarRange, Clock, NotebookPen, Users, Wallet, Waves, TriangleAlert } from "lucide-vue-next"
import type { BaseId, Level, LessonType, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { nowHm, today } from "@/lib/domain/core"
import { sessionSpan } from "@/lib/domain/availability"
import {
  SPORT_COLOR, freeInstructorHours, instructorLoad, oldDebtors, paidState, seesMoney, seesPaidOf, sessionBookings, upcomingSessions, utilisationAt,
} from "@/lib/domain/schedule"
import { fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import PageHeader from "@/components/app/PageHeader.vue"
import StatCard from "@/components/app/StatCard.vue"
import EmptyState from "@/components/app/EmptyState.vue"
import InfoHint from "@/components/app/InfoHint.vue"
import AppIcon from "@/components/shared/AppIcon.vue"
import DashAlerts from "@/components/staff/dashboard/DashAlerts.vue"
import DashFollowUps from "@/components/staff/followups/DashFollowUps.vue"
import SessionSheet from "@/components/staff/schedule/SessionSheet.vue"
import BookingDetailSheet from "@/components/staff/booking/BookingDetailSheet.vue"
import StaffNewBookingDialog from "@/components/staff/booking/StaffNewBookingDialog.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const me = useSession()
const { t, L, eur, day } = useI18n()

const d = computed(() => today(dbs.db))
const now = computed(() => nowHm(dbs.db))
const money = computed(() => seesMoney(me.role))
const isInstructor = computed(() => me.role === "instructor")
const base = computed(() => dbs.db.bases.find((b) => b.id === me.baseId))

const sessionsToday = computed(() => dbs.db.sessions.filter((s) => s.baseId === me.baseId && s.date === d.value && s.status !== "cancelled"))
const kpi = computed(() => {
  const bks = sessionsToday.value.flatMap((s) => sessionBookings(dbs.db, s.id).filter((b) => b.status !== "no_show"))
  const unpaid = dbs.db.tab.filter((e) => e.clientId && !e.paymentId && e.baseId === me.baseId)
  const debt = oldDebtors(dbs.db, me.baseId)
  return {
    lessons: sessionsToday.value.length,
    done: sessionsToday.value.filter((s) => s.status === "done" || sessionSpan(s)[1] <= toMin(now.value)).length,
    people: bks.reduce((n, b) => n + b.seats, 0),
    freeHours: freeInstructorHours(dbs.db, me.baseId, d.value, now.value),
    util: utilisationAt(dbs.db, me.baseId, d.value, now.value),
    openTabs: unpaid.reduce((n, e) => n + e.amount, 0),
    openClients: new Set(unpaid.map((e) => e.clientId)).size,
    oldDebt: debt.reduce((n, x) => n + x.oldDue, 0),
    oldDebtors: debt.length,
  }
})

const next = computed(() => upcomingSessions(dbs.db, me.baseId, d.value, now.value, 8))
const load = computed(() => instructorLoad(dbs.db, me.baseId, d.value).sort((a, b) => b.busyMin - a.busyMin))
const openHours = computed(() => (base.value ? (toMin(base.value.close) - toMin(base.value.open)) / 60 : 10))

// instructor: my lessons today (any base), with participants
const mine = computed(() =>
  dbs.db.sessions
    .filter((s) => s.instructorId === me.instructorId && s.date === d.value && s.status !== "cancelled")
    .sort((a, b) => a.start.localeCompare(b.start))
    .map((s) => ({ s, bookings: sessionBookings(dbs.db, s.id) })),
)

const sportOf = (id: string) => dbs.db.sports.find((x) => x.id === id)
const instructorName = (id: string): string => dbs.db.instructors.find((i) => i.id === id)?.name ?? "—"
const endOf = (start: string, dur: number): string => fromMin(toMin(start) + dur)
function seatsOf(id: string): number {
  return sessionBookings(dbs.db, id).filter((b) => b.status === "booked" || b.status === "completed").reduce((n, b) => n + b.seats, 0)
}
function clientInfo(id: string | null, sportId: string) {
  const c = id ? dbs.db.clients.find((x) => x.id === id) : undefined
  if (!c) return null
  const lv = c.levels[sportId as keyof typeof c.levels]
  return { level: lv ? t(`level.${lv}`) : null, note: c.notes[0]?.text ?? null }
}

const sessionId = ref<string | null>(null)
const sessionOpen = ref(false)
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
const prefill = ref<{ baseId?: BaseId; date?: string; start?: string; instructorId?: string; sportId?: SportId; level?: Level; type?: LessonType } | null>(null)
function newBooking(): void {
  prefill.value = null
  newOpen.value = true
}
function addToSession(sid: string): void {
  const s = dbs.db.sessions.find((x) => x.id === sid)
  if (!s) return
  prefill.value = { baseId: s.baseId, date: s.date, start: s.start, instructorId: s.instructorId, sportId: s.sportId, level: s.level, type: s.type }
  sessionOpen.value = false
  newOpen.value = true
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('sc.dash.title')" :description="`${L(base?.name)} · ${day(d, { weekday: 'long', day: 'numeric', month: 'long' })} · ${now}`">
      <template #actions>
        <Button variant="outline" as-child>
          <NuxtLink to="/staff/schedule"><CalendarRange />{{ t("sc.schedule.title") }}</NuxtLink>
        </Button>
        <Button v-if="money" @click="newBooking"><CalendarPlus />{{ t("sc.book.title") }}</Button>
      </template>
    </PageHeader>

    <!-- KPIs -->
    <div :class="cn('grid gap-3 grid-cols-2', money ? 'lg:grid-cols-6' : 'lg:grid-cols-4')">
      <StatCard :label="t('sc.kpi.lessons')" :value="kpi.lessons" :icon="CalendarClock" :hint="t('sc.kpi.lessonsDone', { n: kpi.done })" to="/staff/schedule" />
      <StatCard :label="t('sc.kpi.people')" :value="kpi.people" :icon="Users" tone="info" />
      <StatCard :label="t('sc.kpi.freeHours')" :value="kpi.freeHours" :icon="Clock" tone="success" :hint="t('sc.kpi.freeHoursHint', { time: now })" />
      <StatCard :label="t('sc.kpi.util')" :value="`${kpi.util}%`" :icon="Activity" :tone="kpi.util >= 80 ? 'warning' : 'default'" :hint="t('sc.kpi.utilHint')" />
      <template v-if="money">
        <StatCard :label="t('sc.kpi.openTabs')" :value="eur(kpi.openTabs)" :icon="Wallet" tone="warning" :hint="t('sc.kpi.openTabsHint', { n: kpi.openClients })" />
        <StatCard :label="t('sc.kpi.oldDebt')" :value="eur(kpi.oldDebt)" :icon="TriangleAlert" :tone="kpi.oldDebt > 0 ? 'danger' : 'success'" :hint="t('sc.kpi.oldDebtHint', { n: kpi.oldDebtors })" />
      </template>
    </div>

    <!-- instructor: my lessons today -->
    <Card v-if="isInstructor" class="gap-0 py-0">
      <CardHeader class="flex flex-row items-center justify-between border-b px-4 py-3">
        <CardTitle class="text-base">{{ t("sc.dash.myLessons") }}</CardTitle>
        <InfoHint :text="t('sc.dash.myLessonsHint')" />
      </CardHeader>
      <CardContent class="p-0">
        <EmptyState v-if="!mine.length" :icon="Waves" :title="t('sc.dash.noMyLessons')" class="m-4" />
        <ul v-else class="divide-y">
          <li v-for="m in mine" :key="m.s.id">
            <button type="button" class="w-full px-4 py-3 text-left hover:bg-accent/40" @click="openSession(m.s.id)">
              <div class="flex flex-wrap items-center gap-2">
                <span class="w-24 shrink-0 text-sm font-semibold tabular-nums">{{ m.s.start }}–{{ endOf(m.s.start, m.s.durationMin) }}</span>
                <span class="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-white" :style="{ background: SPORT_COLOR[m.s.sportId] }">
                  <AppIcon :name="sportOf(m.s.sportId)?.icon ?? ''" class="size-3" />{{ L(sportOf(m.s.sportId)?.name) }}
                </span>
                <span class="text-xs text-muted-foreground">{{ t(`level.${m.s.level}`) }} · {{ t(`type.${m.s.type}`) }}</span>
                <span v-if="m.s.baseId !== me.baseId" class="text-xs text-muted-foreground">· {{ L(dbs.db.bases.find((b) => b.id === m.s.baseId)?.name) }}</span>
                <span :class="cn('ml-auto rounded px-1.5 text-[11px] font-medium', paidState(m.bookings) === 'paid' ? 'bg-success/15 text-success' : 'bg-warning/20 text-warning-foreground')">
                  {{ t(`sc.paidState.${paidState(m.bookings)}`) }}
                </span>
                <span v-if="m.s.status === 'done'" class="rounded bg-success/15 px-1.5 text-[11px] font-medium text-success">{{ t("status.done") }}</span>
              </div>
              <ul class="mt-2 grid gap-1 sm:grid-cols-2">
                <template v-for="b in m.bookings" :key="b.id">
                  <li v-for="(p, i) in b.participants" :key="b.id + i" class="rounded-md bg-muted/50 px-2 py-1 text-sm">
                    <span class="font-medium">{{ p.name }}</span>
                    <span v-if="clientInfo(p.clientId, m.s.sportId)?.level" class="ml-1.5 rounded bg-primary/12 px-1 text-[11px] text-primary">{{ clientInfo(p.clientId, m.s.sportId)?.level }}</span>
                    <span v-if="b.status === 'no_show'" class="ml-1.5 rounded bg-destructive/12 px-1 text-[11px] text-destructive">{{ t("status.no_show") }}</span>
                    <span v-if="clientInfo(p.clientId, m.s.sportId)?.note" class="mt-0.5 flex gap-1 text-xs italic text-muted-foreground">
                      <NotebookPen class="mt-0.5 size-3 shrink-0" /><span class="line-clamp-1">{{ clientInfo(p.clientId, m.s.sportId)?.note }}</span>
                    </span>
                  </li>
                </template>
              </ul>
            </button>
          </li>
        </ul>
      </CardContent>
    </Card>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <!-- next lessons -->
      <Card class="gap-0 py-0 lg:col-span-2">
        <CardHeader class="flex flex-row items-center justify-between border-b px-4 py-3">
          <CardTitle class="text-base">{{ t("sc.dash.next") }}</CardTitle>
          <NuxtLink to="/staff/schedule" class="text-xs font-medium text-primary hover:underline">{{ t("sc.dash.fullDay") }} →</NuxtLink>
        </CardHeader>
        <CardContent class="p-0">
          <EmptyState v-if="!next.length" :icon="CalendarClock" :title="t('sc.dash.noNext')" class="m-4" />
          <ul v-else class="divide-y">
            <li v-for="s in next" :key="s.id">
              <button type="button" class="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-accent/40" @click="openSession(s.id)">
                <span class="w-12 shrink-0 text-sm font-semibold tabular-nums">{{ s.start }}</span>
                <span class="flex size-7 shrink-0 items-center justify-center rounded-md text-white" :style="{ background: SPORT_COLOR[s.sportId] }"><AppIcon :name="sportOf(s.sportId)?.icon ?? ''" class="size-3.5" /></span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium">{{ L(sportOf(s.sportId)?.name) }} · {{ t(`level.${s.level}`) }} · {{ t(`type.${s.type}`) }}</span>
                  <span class="block truncate text-xs text-muted-foreground">{{ instructorName(s.instructorId) }} · {{ sessionBookings(dbs.db, s.id).flatMap((b) => b.participants.map((p) => p.name)).join(", ") }}</span>
                </span>
                <span class="shrink-0 text-xs tabular-nums text-muted-foreground"><Users class="mr-0.5 inline size-3" />{{ seatsOf(s.id) }}</span>
                <span
                  v-if="seesPaidOf(me.role, me.instructorId, s)"
                  :class="cn('hidden shrink-0 rounded px-1.5 text-[11px] font-medium sm:inline', paidState(sessionBookings(dbs.db, s.id)) === 'paid' ? 'bg-success/15 text-success' : 'bg-warning/20 text-warning-foreground')"
                >
                  {{ t(`sc.paidState.${paidState(sessionBookings(dbs.db, s.id))}`) }}
                </span>
              </button>
            </li>
          </ul>
        </CardContent>
      </Card>

      <div class="space-y-5">
        <DashAlerts v-if="money" :base-id="me.baseId" @open-booking="openBooking" />
        <DashFollowUps />

        <!-- instructor load -->
        <Card class="gap-0 py-0">
          <CardHeader class="flex flex-row items-center justify-between border-b px-4 py-3">
            <CardTitle class="text-base">{{ t("sc.dash.load") }}</CardTitle>
            <InfoHint :text="t('sc.dash.loadHint')" />
          </CardHeader>
          <CardContent class="space-y-2.5 px-4 py-3">
            <div v-for="l in load" :key="l.instructor.id" class="text-sm">
              <div class="mb-1 flex items-center justify-between gap-2">
                <span class="inline-flex min-w-0 items-center gap-1.5 truncate"><span class="size-2 shrink-0 rounded-full" :style="{ background: l.instructor.color }" />{{ l.instructor.name }}</span>
                <span class="shrink-0 text-xs tabular-nums text-muted-foreground">{{ t("sc.board.colLoad", { n: l.sessions, h: Math.round((l.busyMin / 60) * 10) / 10 }) }}</span>
              </div>
              <div class="h-1.5 overflow-hidden rounded-full bg-muted">
                <div class="h-full rounded-full" :style="{ width: `${Math.min(100, (l.busyMin / 60 / openHours) * 100)}%`, background: l.instructor.color }" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>

    <SessionSheet v-model:open="sessionOpen" :session-id="sessionId" @add-booking="addToSession" />
    <BookingDetailSheet v-model:open="bookingOpen" :booking-id="bookingId" />
    <StaffNewBookingDialog v-if="money" v-model:open="newOpen" :prefill="prefill" />
  </div>
</template>
