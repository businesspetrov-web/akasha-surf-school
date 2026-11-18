<!-- app/components/staff/reports/ReportActivity.vue -->
<!-- Activity & students: sessions by sport × level, distinct and new students, hours per instructor,
     average group fill and the no-show rate. -->
<script setup lang="ts">
import { computed } from "vue"
import type { Level } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import type { Activity } from "@/lib/domain/reports2"

const props = defineProps<{ data: Activity }>()
const dbs = useDb()
const { t, L } = useI18n()
const LEVELS: Level[] = ["beginner", "intermediate", "advanced"]

const sportName = (id: string): string => L(dbs.db.sports.find((s) => s.id === id)?.name)
const maxCell = computed(() => Math.max(1, ...props.data.matrix.rows.flatMap((r) => LEVELS.map((l) => r.cells[l]))))
const hourItems = computed(() => props.data.instructors.map((i) => ({ label: i.name, value: i.hours, hint: t("reports2.hoursHint", { l: i.lessons, p: i.participants }) })))
</script>

<template>
  <div class="space-y-5">
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiTile :label="t('reports2.students')" :value="String(data.students)" :hint="t('reports2.studentsHint')" />
      <KpiTile :label="t('reports2.newStudents')" :value="String(data.newStudents)" :hint="t('reports2.newStudentsHint')" />
      <KpiTile :label="t('reports2.groupFill')" :value="`${data.avgGroupFill}%`" :hint="t('reports2.groupFillHint', { n: data.groupSessions })" />
      <KpiTile
        :label="t('reports2.noShowRate')"
        :value="`${data.noShowRate}%`"
        :tone="data.noShowRate >= 10 ? 'warning' : 'default'"
        :hint="t('reports2.noShowRateHint', { n: data.noShows, total: data.resolvedSeats })"
      />
    </div>

    <Card class="report-card p-0">
      <div class="flex items-center justify-between p-5 pb-3">
        <h2 class="font-semibold">{{ t("reports2.matrix") }}</h2>
        <InfoHint :text="t('reports2.matrixHint')" />
      </div>
      <p v-if="data.matrix.total === 0" class="px-5 pb-6 text-sm text-muted-foreground">{{ t("reports.noBookings") }}</p>
      <div v-else class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("common.sport") }}</TableHead>
              <TableHead v-for="l in LEVELS" :key="l" class="text-right">{{ t(`level.${l}`) }}</TableHead>
              <TableHead class="text-right">{{ t("common.total") }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="r in data.matrix.rows" :key="r.sportId">
              <TableCell class="font-medium">{{ sportName(r.sportId) }}</TableCell>
              <TableCell v-for="l in LEVELS" :key="l" class="text-right tabular-nums">
                <span
                  class="inline-block min-w-8 rounded px-1.5 py-0.5"
                  :style="r.cells[l] ? { background: `color-mix(in oklab, var(--primary) ${Math.round((r.cells[l] / maxCell) * 35) + 8}%, transparent)` } : undefined"
                >
                  {{ r.cells[l] || "–" }}
                </span>
              </TableCell>
              <TableCell class="text-right font-semibold tabular-nums">{{ r.total }}</TableCell>
            </TableRow>
            <TableRow class="bg-muted/40 font-semibold">
              <TableCell>{{ t("common.total") }}</TableCell>
              <TableCell v-for="l in LEVELS" :key="l" class="text-right tabular-nums">{{ data.matrix.colTotals[l] }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ data.matrix.total }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </Card>

    <Card class="report-card p-5">
      <div class="mb-4 flex items-center justify-between gap-2">
        <h2 class="font-semibold">{{ t("reports2.hoursPerInstructor") }}</h2>
        <InfoHint :text="t('reports.instructorHint')" />
      </div>
      <BarList v-if="hourItems.length" :items="hourItems" :format="(v: number) => `${v} ${t('common.hours')}`" />
      <p v-else class="py-6 text-center text-sm text-muted-foreground">{{ t("reports.noBookings") }}</p>
    </Card>
  </div>
</template>
