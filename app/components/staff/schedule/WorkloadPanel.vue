<!-- app/components/staff/schedule/WorkloadPanel.vue -->
<!-- Instructor workload for the period on screen (day / week / month): lessons, hours, participants,
     % of the hours the instructor is available (opening hours × working days minus days off), days
     off. Above 85% is highlighted as overload. Table on desktop, cards on a phone. -->
<script setup lang="ts">
import { computed } from "vue"
import { TriangleAlert } from "lucide-vue-next"
import type { BaseId } from "@/types/domain"
import { instructorWorkload, periodRange, type ScheduleView } from "@/lib/domain/workload"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import InfoHint from "@/components/app/InfoHint.vue"

const props = defineProps<{ baseId: BaseId; view: ScheduleView; date: string; myInstructorId: string | null }>()

const dbs = useDb()
const { t, dateShort } = useI18n()

const range = computed(() => periodRange(props.view, props.date))
const rows = computed(() => instructorWorkload(dbs.db, props.baseId, range.value.from, range.value.to))
const totals = computed(() => ({
  n: rows.value.reduce((s, r) => s + r.lessons, 0),
  h: Math.round(rows.value.reduce((s, r) => s + r.minutes, 0) / 6) / 10,
  p: rows.value.reduce((s, r) => s + r.participants, 0),
}))
const periodLabel = computed(() =>
  range.value.from === range.value.to ? dateShort(range.value.from) : `${dateShort(range.value.from)} – ${dateShort(range.value.to)}`,
)
function barTone(pct: number): string {
  return pct > 85 ? "bg-destructive" : pct > 60 ? "bg-warning" : "bg-primary"
}
</script>

<template>
  <Card class="gap-0 p-4">
    <div class="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
      <h2 class="font-semibold">{{ t("sv.wl.title") }}</h2>
      <span class="text-sm text-muted-foreground">{{ t(`sv.wl.period.${view}`) }} · {{ periodLabel }}</span>
      <InfoHint :text="t('sv.wl.hint')" />
      <span class="text-xs text-muted-foreground sm:ml-auto">{{ t("sv.wl.totals", totals) }}</span>
    </div>

    <p v-if="!rows.length" class="py-4 text-center text-sm text-muted-foreground">{{ t("sv.wl.none") }}</p>

    <!-- desktop table -->
    <div v-else class="hidden overflow-x-auto md:block">
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b text-left text-xs text-muted-foreground">
            <th class="py-2 pr-3 font-medium">{{ t("sv.wl.instructor") }}</th>
            <th class="px-2 py-2 text-right font-medium">{{ t("sv.wl.lessons") }}</th>
            <th class="px-2 py-2 text-right font-medium">{{ t("sv.wl.hours") }}</th>
            <th class="px-2 py-2 text-right font-medium">{{ t("sv.wl.participants") }}</th>
            <th class="w-[34%] px-2 py-2 font-medium">{{ t("sv.wl.load") }}</th>
            <th class="py-2 pl-2 text-right font-medium">{{ t("sv.wl.daysOff") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.instructor.id" :class="cn('border-b last:border-b-0', r.overload && 'bg-destructive/5', r.instructor.id === myInstructorId && 'bg-brand-sun/10')">
            <td class="py-2 pr-3">
              <span class="flex items-center gap-1.5 font-medium">
                <span class="size-2.5 shrink-0 rounded-full" :style="{ background: r.instructor.color }" />
                <span class="truncate">{{ r.instructor.name }}</span>
                <span v-if="r.overload" class="inline-flex items-center gap-0.5 rounded bg-destructive/12 px-1.5 text-[11px] font-semibold text-destructive">
                  <TriangleAlert class="size-3" />{{ t("sv.wl.overload") }}
                </span>
              </span>
            </td>
            <td class="px-2 py-2 text-right tabular-nums">{{ r.lessons }}</td>
            <td class="px-2 py-2 text-right tabular-nums">{{ r.hours }}</td>
            <td class="px-2 py-2 text-right tabular-nums">{{ r.participants }}</td>
            <td class="px-2 py-2">
              <div class="flex items-center gap-2">
                <span class="block h-2 flex-1 overflow-hidden rounded-full bg-muted">
                  <span :class="cn('block h-full rounded-full', barTone(r.pct))" :style="{ width: `${Math.min(100, r.pct)}%` }" />
                </span>
                <span :class="cn('w-10 text-right text-xs font-semibold tabular-nums', r.overload && 'text-destructive')">{{ r.pct }}%</span>
              </div>
              <span class="text-[11px] text-muted-foreground">{{ t("sv.wl.ofAvailable", { h: r.hours, a: r.availableHours }) }}</span>
            </td>
            <td class="py-2 pl-2 text-right tabular-nums">{{ r.daysOff || "—" }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- phone cards -->
    <ul v-if="rows.length" class="grid gap-2 md:hidden">
      <li v-for="r in rows" :key="r.instructor.id" :class="cn('rounded-md border p-2.5', r.overload && 'border-destructive/40 bg-destructive/5')">
        <div class="flex items-center gap-1.5 text-sm font-medium">
          <span class="size-2.5 shrink-0 rounded-full" :style="{ background: r.instructor.color }" />
          <span class="min-w-0 flex-1 truncate">{{ r.instructor.name }}</span>
          <span :class="cn('text-xs font-semibold tabular-nums', r.overload && 'text-destructive')">{{ r.pct }}%</span>
        </div>
        <span class="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
          <span :class="cn('block h-full rounded-full', barTone(r.pct))" :style="{ width: `${Math.min(100, r.pct)}%` }" />
        </span>
        <p class="mt-1 text-[11px] text-muted-foreground">
          {{ r.lessons }} {{ t("sv.wl.lessons").toLowerCase() }} · {{ t("sv.wl.ofAvailable", { h: r.hours, a: r.availableHours }) }} · {{ r.participants }} {{ t("sv.wl.participants").toLowerCase() }}<template v-if="r.daysOff"> · {{ r.daysOff }} {{ t("sv.wl.daysOff").toLowerCase() }}</template>
        </p>
      </li>
    </ul>
  </Card>
</template>
