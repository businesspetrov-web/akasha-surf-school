<!-- app/pages/staff/lesson-reports.vue -->
<!-- Lesson outcome reports. Instructors: their lessons (today and the past week) still to report, and
     their reports. Reception / manager: the queue to confirm (final amounts), lessons not reported
     yet and the confirmed history — all for the base they work at. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CheckCheck, ClipboardCheck, ClipboardList, Hourglass, Pencil } from "lucide-vue-next"
import type { LessonReport, Session } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { canReport, reportBookings, sessionsToReport } from "@/lib/domain/lessonreports"
import { SPORT_COLOR, seesMoney } from "@/lib/domain/schedule"
import { fromMin, toMin } from "@/lib/time"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import AppIcon from "@/components/shared/AppIcon.vue"
import LessonReportForm from "@/components/staff/lessonreports/LessonReportForm.vue"
import LessonReportConfirm from "@/components/staff/lessonreports/LessonReportConfirm.vue"
import LessonReportSummary from "@/components/staff/lessonreports/LessonReportSummary.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const me = useSession()
const { t, L, day } = useI18n()

const money = computed(() => seesMoney(me.role))
const isInstructor = computed(() => me.role === "instructor")
const accessOff = computed(() => isInstructor.value && dbs.db.settings.instructorAccess?.canReportOutcome === false)

const sessionOf = (id: string): Session | undefined => dbs.db.sessions.find((s) => s.id === id)
const inScope = (s: Session | undefined): boolean => !!s && (isInstructor.value ? s.instructorId === me.instructorId : s.baseId === me.baseId)

// to report: instructors see their own, money staff the whole base
const toReport = computed(() => {
  // the desk sees today and yesterday (older ones are usually closed by the end-of-day routine)
  const list = sessionsToReport(dbs.db, isInstructor.value ? me.instructorId : null, isInstructor.value ? 7 : 1)
  return isInstructor.value ? list : list.filter((s) => s.baseId === me.baseId)
})
const reports = computed(() =>
  dbs.db.lessonReports
    .filter((r) => inScope(sessionOf(r.sessionId)))
    .sort((a, b) => (b.confirmedAt ?? b.reportedAt).localeCompare(a.confirmedAt ?? a.reportedAt)),
)
const pending = computed(() => reports.value.filter((r) => r.status === "reported"))
const confirmed = computed(() => reports.value.filter((r) => r.status === "confirmed").slice(0, 60))

const tab = ref(money.value ? "confirm" : "todo")

const formOpen = ref(false)
const formSession = ref<string | null>(null)
function openForm(sessionId: string): void {
  formSession.value = sessionId
  formOpen.value = true
}
const confirmOpen = ref(false)
const confirmId = ref<string | null>(null)
function openConfirm(r: LessonReport): void {
  confirmId.value = r.id
  confirmOpen.value = true
}

function sessionLine(s: Session | undefined): string {
  if (!s) return "—"
  const sport = dbs.db.sports.find((x) => x.id === s.sportId)
  return `${L(sport?.name)} · ${t(`level.${s.level}`)} · ${t(`type.${s.type}`)}`
}
function when(s: Session | undefined): string {
  return s ? `${day(s.date)} · ${s.start}–${fromMin(toMin(s.start) + s.durationMin)}` : ""
}
function people(s: Session): number {
  return reportBookings(dbs.db, s.id).reduce((n, b) => n + b.seats, 0)
}
function instructorName(s: Session | undefined): string {
  return dbs.db.instructors.find((i) => i.id === s?.instructorId)?.name ?? "—"
}
function sportIcon(s: Session | undefined): string {
  return dbs.db.sports.find((x) => x.id === s?.sportId)?.icon ?? ""
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('lr.pageTitle')" :description="isInstructor ? t('lr.pageDescInstructor') : t('lr.pageDesc')">
      <template #actions>
        <InfoHint :text="t('lr.rulesHint')" />
      </template>
    </PageHeader>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-3">
      <StatCard :label="t('lr.stat.toReport')" :value="toReport.length" :icon="ClipboardList" :tone="toReport.length ? 'warning' : 'default'" />
      <StatCard :label="t('lr.stat.toConfirm')" :value="pending.length" :icon="Hourglass" :tone="pending.length ? 'info' : 'default'" />
      <StatCard class="col-span-2 lg:col-span-1" :label="t('lr.stat.confirmed')" :value="reports.length - pending.length" :icon="CheckCheck" tone="success" />
    </div>

    <p v-if="accessOff" class="rounded-md bg-warning/15 p-3 text-sm text-warning-foreground">{{ t("lr.accessOff") }}</p>

    <Tabs v-model="tab" class="space-y-4">
      <div class="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        <TabsList class="inline-flex h-auto w-max gap-1 rounded-xl p-1">
          <TabsTrigger v-if="money" value="confirm" class="rounded-lg px-3 py-2">
            {{ t("lr.tab.confirm") }}<span v-if="pending.length" class="ml-1.5 rounded-full bg-primary/15 px-1.5 text-[11px] font-bold text-primary">{{ pending.length }}</span>
          </TabsTrigger>
          <TabsTrigger value="todo" class="rounded-lg px-3 py-2">
            {{ isInstructor ? t("lr.tab.mine") : t("lr.tab.todo") }}<span v-if="toReport.length" class="ml-1.5 rounded-full bg-warning/25 px-1.5 text-[11px] font-bold">{{ toReport.length }}</span>
          </TabsTrigger>
          <TabsTrigger v-if="isInstructor" value="sent" class="rounded-lg px-3 py-2">{{ t("lr.tab.sent") }}</TabsTrigger>
          <TabsTrigger value="history" class="rounded-lg px-3 py-2">{{ t("lr.tab.history") }}</TabsTrigger>
        </TabsList>
      </div>

      <!-- reception / manager: the queue to confirm -->
      <TabsContent v-if="money" value="confirm">
        <EmptyState v-if="!pending.length" :icon="CheckCheck" :title="t('lr.empty.confirm')" :description="t('lr.empty.confirmDesc')" />
        <div v-else class="grid gap-3 md:grid-cols-2">
          <Card v-for="r in pending" :key="r.id" class="gap-3 p-4">
            <div class="flex items-start gap-3">
              <span class="flex size-9 shrink-0 items-center justify-center rounded-md text-white" :style="{ background: SPORT_COLOR[sessionOf(r.sessionId)?.sportId ?? 'surf'] }"><AppIcon :name="sportIcon(sessionOf(r.sessionId))" class="size-4.5" /></span>
              <div class="min-w-0 flex-1">
                <p class="truncate font-semibold">{{ sessionLine(sessionOf(r.sessionId)) }}</p>
                <p class="text-xs text-muted-foreground">{{ when(sessionOf(r.sessionId)) }} · {{ instructorName(sessionOf(r.sessionId)) }}</p>
              </div>
            </div>
            <LessonReportSummary :report="r" compact />
            <div class="flex flex-wrap justify-end gap-1.5">
              <Button size="sm" variant="outline" @click="openForm(r.sessionId)"><Pencil />{{ t("common.edit") }}</Button>
              <Button size="sm" @click="openConfirm(r)"><CheckCheck />{{ t("lr.confirm.open") }}</Button>
            </div>
          </Card>
        </div>
      </TabsContent>

      <!-- lessons without a report -->
      <TabsContent value="todo">
        <EmptyState v-if="!toReport.length" :icon="ClipboardCheck" :title="t('lr.empty.todo')" :description="t('lr.empty.todoDesc')" />
        <Card v-else class="divide-y p-0">
          <div v-for="s in toReport" :key="s.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-md text-white" :style="{ background: SPORT_COLOR[s.sportId] }"><AppIcon :name="sportIcon(s)" class="size-4.5" /></span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold">{{ sessionLine(s) }}</p>
              <p class="text-xs text-muted-foreground">
                {{ when(s) }}<template v-if="!isInstructor"> · {{ instructorName(s) }}</template> · {{ t("lr.people", { n: people(s) }) }}
              </p>
            </div>
            <Button size="sm" :disabled="!me.actor || !canReport(dbs.db, me.actor, s)" @click="openForm(s.id)"><ClipboardCheck />{{ t("lr.report") }}</Button>
          </div>
        </Card>
      </TabsContent>

      <!-- instructor: sent, waiting for confirmation (still editable) -->
      <TabsContent v-if="isInstructor" value="sent">
        <EmptyState v-if="!pending.length" :icon="Hourglass" :title="t('lr.empty.sent')" />
        <div v-else class="grid gap-3 md:grid-cols-2">
          <Card v-for="r in pending" :key="r.id" class="gap-3 p-4">
            <div>
              <p class="truncate font-semibold">{{ sessionLine(sessionOf(r.sessionId)) }}</p>
              <p class="text-xs text-muted-foreground">{{ when(sessionOf(r.sessionId)) }}</p>
            </div>
            <LessonReportSummary :report="r" compact />
            <div class="flex justify-end">
              <Button size="sm" variant="outline" :disabled="accessOff" @click="openForm(r.sessionId)"><Pencil />{{ t("common.edit") }}</Button>
            </div>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="history">
        <EmptyState v-if="!confirmed.length" :icon="CheckCheck" :title="t('lr.empty.history')" />
        <div v-else class="grid gap-3 md:grid-cols-2">
          <Card v-for="r in confirmed" :key="r.id" class="gap-3 p-4">
            <div>
              <p class="truncate font-semibold">{{ sessionLine(sessionOf(r.sessionId)) }}</p>
              <p class="text-xs text-muted-foreground">{{ when(sessionOf(r.sessionId)) }} · {{ instructorName(sessionOf(r.sessionId)) }}</p>
            </div>
            <LessonReportSummary :report="r" compact />
          </Card>
        </div>
      </TabsContent>
    </Tabs>

    <LessonReportForm v-model:open="formOpen" :session-id="formSession" />
    <LessonReportConfirm v-model:open="confirmOpen" :report-id="confirmId" />
  </div>
</template>
