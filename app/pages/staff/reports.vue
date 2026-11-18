<!-- app/pages/staff/reports.vue -->
<!-- Manager reports: revenue by period / source / base, most booked sports, load by weekday × hour,
     instructor load, expenses and the net result. Release 2 adds tabs for finances (received vs
     outstanding, methods, money on account, deposits), activity & students and equipment & rentals.
     Export to Excel (several sheets) and Print/PDF. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import * as XLSX from "xlsx"
import { FileSpreadsheet, Printer } from "lucide-vue-next"
import type { BaseId } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { money, today } from "@/lib/domain/core"
import { buildReport, presetRange, type Preset } from "@/lib/domain/reports"
import { buildReport2 } from "@/lib/domain/reports2"
import { daysBetween } from "@/lib/time"
import { cn } from "@/lib/utils"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const { t, L, eur, dateShort, day } = useI18n()

const todayIso = computed(() => today(dbs.db))
const preset = ref<Preset | "custom">("month")
const range = ref(presetRange("month", todayIso.value, dbs.db.settings.seasonStart, dbs.db.settings.seasonEnd))
const base = ref<"all" | BaseId>("all")

function applyPreset(p: Preset): void {
  preset.value = p
  range.value = presetRange(p, todayIso.value, dbs.db.settings.seasonStart, dbs.db.settings.seasonEnd)
}
function setFrom(v: string | number): void {
  preset.value = "custom"
  range.value = { ...range.value, from: String(v) }
}
function setTo(v: string | number): void {
  preset.value = "custom"
  range.value = { ...range.value, to: String(v) }
}

const valid = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(range.value.from) && /^\d{4}-\d{2}-\d{2}$/.test(range.value.to) && range.value.from <= range.value.to)
const filter = computed(() => ({ from: range.value.from, to: range.value.to, baseId: base.value === "all" ? null : base.value }))
const r = computed(() => buildReport(dbs.db, filter.value))
const r2 = computed(() => buildReport2(dbs.db, filter.value))
const TABS = ["overview", "finances", "activity", "equipment"] as const
const tab = ref<(typeof TABS)[number]>("overview")
const nDays = computed(() => (valid.value ? daysBetween(range.value.from, range.value.to) + 1 : 0))
const baseLabel = computed(() => (base.value === "all" ? t("reports.allBases") : L(dbs.db.bases.find((b) => b.id === base.value)?.name)))
const periodLabel = computed(() => `${dateShort(range.value.from)} – ${dateShort(range.value.to)}`)

// Revenue chart: columns for up to ~5 weeks, a trend line for longer periods.
const dayValues = computed(() => r.value.byDay.map((d) => d.total))
const dayLabels = computed(() => {
  const n = r.value.byDay.length
  const every = n <= 10 ? 1 : n <= 31 ? 3 : 14
  return r.value.byDay.map((d, i) => (i % every === 0 ? (n <= 10 ? day(d.date, { weekday: "short", day: "numeric" }) : n <= 31 ? d.date.slice(8, 10) : `${d.date.slice(8, 10)}.${d.date.slice(5, 7)}`) : ""))
})
const bestDay = computed(() => [...r.value.byDay].sort((a, b) => b.total - a.total)[0])
const activeDays = computed(() => r.value.byDay.filter((d) => d.total > 0).length)
const avgDay = computed(() => (activeDays.value ? money(r.value.revenue / activeDays.value) : 0))

const sourceItems = computed(() => r.value.bySource.map((s) => ({ label: t(`source.${s.source}`), value: s.amount })))
const baseItems = computed(() => r.value.byBase.map((b) => ({ label: L(dbs.db.bases.find((x) => x.id === b.baseId)?.name), value: b.amount })))
const sportItems = computed(() =>
  r.value.sports.map((s) => ({ label: L(dbs.db.sports.find((x) => x.id === s.sportId)?.name), value: s.people, hint: t("reports.sportHint", { b: s.bookings, p: s.people }) })),
)
const expenseItems = computed(() => r.value.expenseCats.map((c) => ({ label: c.category, value: c.amount })))
const insTotals = computed(() => ({
  lessons: r.value.instructors.reduce((s, i) => s + i.lessons, 0),
  hours: money(r.value.instructors.reduce((s, i) => s + i.hours, 0)),
  participants: r.value.instructors.reduce((s, i) => s + i.participants, 0),
  noShows: r.value.instructors.reduce((s, i) => s + i.noShows, 0),
}))
const maxHours = computed(() => Math.max(1, ...r.value.instructors.map((i) => i.hours)))

function exportExcel(): void {
  const rep = r.value
  const wb = XLSX.utils.book_new()
  const add = (name: string, rows: Record<string, string | number>[]): void => {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ "—": "" }]), name.slice(0, 31))
  }
  add(t("reports.sheet.summary"), [
    { [t("reports.col.metric")]: t("reports.period"), [t("reports.col.value")]: periodLabel.value },
    { [t("reports.col.metric")]: t("common.base"), [t("reports.col.value")]: baseLabel.value },
    { [t("reports.col.metric")]: t("reports.revenue"), [t("reports.col.value")]: rep.revenue },
    { [t("reports.col.metric")]: t("method.cash"), [t("reports.col.value")]: rep.cash },
    { [t("reports.col.metric")]: t("method.online"), [t("reports.col.value")]: rep.online },
    { [t("reports.col.metric")]: t("reports.expenses"), [t("reports.col.value")]: rep.expenses },
    { [t("reports.col.metric")]: t("reports.net"), [t("reports.col.value")]: rep.net },
  ])
  add(t("reports.sheet.days"), rep.byDay.map((d) => ({ [t("common.date")]: d.date, [t("method.cash")]: d.cash, [t("method.online")]: d.online, [t("common.total")]: d.total })))
  add(t("reports.sheet.sources"), rep.bySource.map((s) => ({ [t("reports.col.source")]: t(`source.${s.source}`), [t("common.amount")]: s.amount })))
  add(t("reports.sheet.bases"), rep.byBase.map((b) => ({ [t("common.base")]: L(dbs.db.bases.find((x) => x.id === b.baseId)?.name), [t("common.amount")]: b.amount })))
  add(t("reports.sheet.sports"), rep.sports.map((s) => ({ [t("common.sport")]: L(dbs.db.sports.find((x) => x.id === s.sportId)?.name), [t("reports.col.bookings")]: s.bookings, [t("reports.col.people")]: s.people })))
  add(
    t("reports.sheet.load"),
    rep.heat.rows.map((row) => {
      const o: Record<string, string | number> = { [t("reports.col.weekday")]: t(`reports.wd.${row.weekday}`) }
      rep.heat.hours.forEach((h, i) => (o[`${String(h).padStart(2, "0")}:00`] = row.cells[i] ?? 0))
      return o
    }),
  )
  add(
    t("reports.sheet.instructors"),
    rep.instructors.map((i) => ({ [t("common.instructor")]: i.name, [t("reports.col.lessons")]: i.lessons, [t("reports.col.hours")]: i.hours, [t("reports.col.participants")]: i.participants, [t("reports.col.noShows")]: i.noShows })),
  )
  add(t("reports.sheet.expenses"), rep.expenseCats.map((c) => ({ [t("expenses.category")]: c.category, [t("common.amount")]: c.amount })))
  addRelease2Sheets(add)
  XLSX.writeFile(wb, `akasha-report-${range.value.from}_${range.value.to}${base.value === "all" ? "" : "-" + base.value}.xlsx`)
}
// Release-2 sheets: finances, sessions matrix, students, rentals, pools, deposits, repair.
function addRelease2Sheets(add: (name: string, rows: Record<string, string | number>[]) => void): void {
  const { finances: fin, activity: act, equipment: eq } = r2.value
  const M = t("reports.col.metric")
  const V = t("reports.col.value")
  const kind = (k: string, tier: string | null): string => (tier ? `${t(`equip.${k}`)} · ${t(`tier.${tier}`)}` : t(`equip.${k}`))
  add(t("reports2.sheet.finances"), [
    { [M]: t("reports2.received"), [V]: fin.received },
    { [M]: t("reports2.outstanding"), [V]: fin.outstanding },
    { [M]: t("reports2.outstandingClients"), [V]: fin.outstandingClients },
    { [M]: t("reports2.onAccount"), [V]: fin.onAccount },
    { [M]: t("reports2.depositsHeld"), [V]: fin.depositsHeld },
    ...fin.byMethod.map((m) => ({ [M]: t(`reports2.m.${m.key}`), [V]: m.amount })),
  ])
  add(
    t("reports2.sheet.matrix"),
    act.matrix.rows.map((row) => ({
      [t("common.sport")]: L(dbs.db.sports.find((x) => x.id === row.sportId)?.name),
      [t("level.beginner")]: row.cells.beginner,
      [t("level.intermediate")]: row.cells.intermediate,
      [t("level.advanced")]: row.cells.advanced,
      [t("common.total")]: row.total,
    })),
  )
  add(t("reports2.sheet.students"), [
    { [M]: t("reports2.students"), [V]: act.students },
    { [M]: t("reports2.newStudents"), [V]: act.newStudents },
    { [M]: t("reports2.groupFill"), [V]: act.avgGroupFill },
    { [M]: t("reports2.noShowRate"), [V]: act.noShowRate },
    ...act.instructors.map((i) => ({ [M]: `${t("reports.col.hours")} · ${i.name}`, [V]: i.hours })),
  ])
  add(t("reports2.sheet.rentals"), eq.rentals.map((x) => ({ [t("reports2.kind")]: kind(x.kind, x.tier), [t("reports2.rentals")]: x.rentals, [t("reports2.items")]: x.items, [t("reports2.itemHours")]: x.hours })))
  add(
    t("reports2.sheet.pools"),
    eq.pools.map((p) => ({
      [t("reports2.pool")]: kind(p.kind, p.tier),
      [t("common.base")]: L(dbs.db.bases.find((b) => b.id === p.baseId)?.name),
      [t("reports2.qty")]: p.qty,
      [t("reports2.itemHours")]: p.usedHours,
      [t("reports2.capacityHours")]: p.capacityHours,
      [t("reports2.utilisationCol")]: p.utilisation,
    })),
  )
  add(
    t("reports2.sheet.deposits"),
    (["taken", "refunded", "retained", "held"] as const).map((k) => ({ [t("common.status")]: t(`reports2.dep.${k}`), [t("reports2.count")]: eq.deposits[k].count, [t("common.amount")]: eq.deposits[k].amount })),
  )
  add(
    t("reports2.sheet.repair"),
    eq.repair.map((i) => ({ [t("common.name")]: i.name, [t("reports2.size")]: i.size, [t("common.base")]: L(dbs.db.bases.find((b) => b.id === i.baseId)?.name), [t("reports2.qty")]: i.qty, [t("common.notes")]: i.note })),
  )
}
function print(): void {
  window.print()
}
</script>

<template>
  <div class="report space-y-5">
    <PageHeader :title="t('reports.pageTitle')" :description="t('reports.pageDesc')">
      <template #actions>
        <Button variant="outline" class="print:hidden" :disabled="!valid" @click="exportExcel"><FileSpreadsheet class="size-4" />{{ t("common.exportExcel") }}</Button>
        <Button variant="outline" class="print:hidden" :disabled="!valid" @click="print"><Printer class="size-4" />{{ t("common.print") }}</Button>
      </template>
    </PageHeader>

    <!-- filters -->
    <Card class="flex flex-col gap-3 p-4 print:hidden lg:flex-row lg:items-end">
      <div class="flex flex-wrap gap-1.5">
        <Button
          v-for="p in (['week', 'month', 'season'] as const)"
          :key="p"
          size="sm"
          :variant="preset === p ? 'default' : 'outline'"
          @click="applyPreset(p)"
        >
          {{ t(`reports.preset.${p}`) }}
        </Button>
      </div>
      <div class="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-3">
        <label class="space-y-1 text-xs text-muted-foreground">
          {{ t("common.from") }}
          <Input :model-value="range.from" type="date" @update:model-value="setFrom" />
        </label>
        <label class="space-y-1 text-xs text-muted-foreground">
          {{ t("common.to") }}
          <Input :model-value="range.to" type="date" @update:model-value="setTo" />
        </label>
        <label class="col-span-2 space-y-1 text-xs text-muted-foreground sm:col-span-1">
          {{ t("common.base") }}
          <Select v-model="base">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("reports.allBases") }}</SelectItem>
              <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
            </SelectContent>
          </Select>
        </label>
      </div>
    </Card>
    <p v-if="!valid" class="text-sm text-destructive print:hidden">{{ t("reports.invalidRange") }}</p>

    <p class="hidden text-sm print:block">{{ t("reports.printHeader", { period: periodLabel, base: baseLabel, days: nDays }) }}</p>

    <Tabs v-model="tab" class="space-y-5">
      <div class="-mx-3 overflow-x-auto px-3 print:hidden sm:mx-0 sm:px-0">
        <TabsList class="w-max">
          <TabsTrigger v-for="k in TABS" :key="k" :value="k">{{ t(`reports2.tab.${k}`) }}</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="finances"><ReportFinances :data="r2.finances" /></TabsContent>
      <TabsContent value="activity"><ReportActivity :data="r2.activity" /></TabsContent>
      <TabsContent value="equipment"><ReportEquipment :data="r2.equipment" /></TabsContent>
      <TabsContent value="overview" class="space-y-5">
        <!-- KPIs -->
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiTile
            :label="t('reports.revenue')"
            :value="eur(r.revenue)"
            :parts="[
              { key: 'cash', label: t('method.cash'), value: eur(r.cash) },
              { key: 'online', label: t('method.online'), value: eur(r.online) },
            ]"
          />
          <KpiTile :label="t('reports.expenses')" :value="eur(r.expenses)" :hint="t('reports.expensesHint')" />
          <KpiTile :label="t('reports.net')" :value="eur(r.net)" :tone="r.net < 0 ? 'danger' : 'default'" :hint="t('reports.netHint')" />
          <KpiTile :label="t('reports.avgDay')" :value="eur(avgDay)" :hint="bestDay && bestDay.total > 0 ? t('reports.bestDay', { date: dateShort(bestDay.date), amount: eur(bestDay.total) }) : undefined" />
        </div>

        <!-- revenue by day -->
        <Card class="report-card p-5">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold">{{ t("reports.byDay") }}</h2>
            <span class="text-xs text-muted-foreground">{{ t("reports.activeDays", { n: activeDays, total: nDays }) }}</span>
          </div>
          <p v-if="r.revenue === 0" class="py-10 text-center text-sm text-muted-foreground">{{ t("reports.noRevenue") }}</p>
          <div v-else-if="dayValues.length <= 35" class="overflow-x-auto pb-1">
            <ColumnChart :data="dayValues" :labels="dayLabels" :height="200" :style="{ minWidth: dayValues.length * 18 + 'px' }" />
          </div>
          <TrendAreaChart v-else :data="dayValues" :labels="dayLabels" :height="220" />
        </Card>

        <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card class="report-card p-5">
            <h2 class="mb-4 font-semibold">{{ t("reports.bySource") }}</h2>
            <BarList v-if="sourceItems.length" :items="sourceItems" :format="eur" />
            <p v-else class="py-6 text-center text-sm text-muted-foreground">{{ t("reports.noRevenue") }}</p>
          </Card>
          <Card class="report-card p-5">
            <h2 class="mb-4 font-semibold">{{ t("reports.byBase") }}</h2>
            <BarList :items="baseItems" :format="eur" />
            <div class="mt-6 border-t pt-4">
              <div class="mb-3 flex items-center justify-between">
                <h3 class="text-sm font-semibold">{{ t("reports.topSports") }}</h3>
                <InfoHint :text="t('reports.topSportsHint')" />
              </div>
              <BarList v-if="sportItems.length" :items="sportItems" />
              <p v-else class="py-4 text-center text-sm text-muted-foreground">{{ t("reports.noBookings") }}</p>
            </div>
          </Card>
        </div>

        <Card class="report-card p-5">
          <div class="mb-4 flex items-center justify-between gap-2">
            <h2 class="font-semibold">{{ t("reports.load") }}</h2>
            <InfoHint :text="t('reports.loadHint')" />
          </div>
          <LoadHeatmap :data="r.heat" />
        </Card>

        <Card class="report-card p-0">
          <div class="flex items-center justify-between p-5 pb-3">
            <h2 class="font-semibold">{{ t("reports.instructorLoad") }}</h2>
            <InfoHint :text="t('reports.instructorHint')" />
          </div>
          <p v-if="r.instructors.length === 0" class="px-5 pb-6 text-sm text-muted-foreground">{{ t("reports.noBookings") }}</p>
          <div v-else class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{{ t("common.instructor") }}</TableHead>
                  <TableHead class="text-right">{{ t("reports.col.lessons") }}</TableHead>
                  <TableHead class="text-right">{{ t("reports.col.hours") }}</TableHead>
                  <TableHead class="text-right">{{ t("reports.col.participants") }}</TableHead>
                  <TableHead class="text-right">{{ t("reports.col.noShows") }}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="i in r.instructors" :key="i.instructorId">
                  <TableCell>
                    <p class="font-medium">{{ i.name }}</p>
                    <div class="mt-1 h-1.5 w-full max-w-[12rem] overflow-hidden rounded-full bg-muted">
                      <div class="h-full rounded-full bg-primary" :style="{ width: (i.hours / maxHours) * 100 + '%' }" />
                    </div>
                  </TableCell>
                  <TableCell class="text-right tabular-nums">{{ i.lessons }}</TableCell>
                  <TableCell class="text-right tabular-nums">{{ i.hours }}</TableCell>
                  <TableCell class="text-right tabular-nums">{{ i.participants }}</TableCell>
                  <TableCell :class="cn('text-right tabular-nums', i.noShows > 0 && 'text-destructive')">{{ i.noShows }}</TableCell>
                </TableRow>
                <TableRow class="bg-muted/40 font-semibold">
                  <TableCell>{{ t("common.total") }}</TableCell>
                  <TableCell class="text-right tabular-nums">{{ insTotals.lessons }}</TableCell>
                  <TableCell class="text-right tabular-nums">{{ insTotals.hours }}</TableCell>
                  <TableCell class="text-right tabular-nums">{{ insTotals.participants }}</TableCell>
                  <TableCell class="text-right tabular-nums">{{ insTotals.noShows }}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </Card>

        <Card class="report-card p-5">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold">{{ t("reports.expensesNet") }}</h2>
            <div class="text-right text-sm">
              <p class="text-muted-foreground">{{ eur(r.revenue) }} − {{ eur(r.expenses) }} =</p>
              <p :class="cn('text-lg font-bold tabular-nums', r.net < 0 ? 'text-destructive' : 'text-success')">{{ eur(r.net) }}</p>
            </div>
          </div>
          <BarList v-if="expenseItems.length" :items="expenseItems" :format="eur" />
          <p v-else class="py-6 text-center text-sm text-muted-foreground">{{ t("expenses.noneInPeriod") }}</p>
        </Card>
      </TabsContent>
    </Tabs>
  </div>
</template>

<style>
@media print {
  @page {
    size: A4;
    margin: 12mm;
  }
  .report .report-card {
    break-inside: avoid;
    box-shadow: none;
  }
  .report .overflow-x-auto,
  .report .overflow-auto {
    overflow: visible !important;
  }
}
</style>
