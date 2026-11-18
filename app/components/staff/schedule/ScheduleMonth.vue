<!-- app/components/staff/schedule/ScheduleMonth.vue -->
<!-- Month view: a Monday-first calendar; each day shows lessons, participants and a utilisation bar
     (booked hours vs the instructors' working hours that day), camps / blocks and days off. Click a
     day → that day's board. On a phone it becomes a list of the month's days. -->
<script setup lang="ts">
import { computed } from "vue"
import { Ban, Tent, UserX } from "lucide-vue-next"
import type { BaseId } from "@/types/domain"
import { monthGrid, weekStart, type MonthCell } from "@/lib/domain/workload"
import { today } from "@/lib/domain/core"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { addDays } from "@/lib/time"
import { cn } from "@/lib/utils"
import InfoHint from "@/components/app/InfoHint.vue"

const props = defineProps<{ baseId: BaseId; date: string }>()
const emit = defineEmits<{ openDay: [string] }>()

const dbs = useDb()
const { t, day } = useI18n()

const weeks = computed(() => monthGrid(dbs.db, props.baseId, props.date))
const todayIso = computed(() => today(dbs.db))
const weekdays = computed(() => {
  const mon = weekStart(props.date)
  return [0, 1, 2, 3, 4, 5, 6].map((i) => day(addDays(mon, i), { weekday: "short" }))
})
const inMonth = computed(() => weeks.value.flat().filter((c) => c.inMonth))

function barTone(pct: number): string {
  return pct > 85 ? "bg-destructive" : pct > 60 ? "bg-warning" : "bg-primary"
}
function label(c: MonthCell): string {
  const s = c.summary
  return `${day(c.date, { weekday: "long", day: "numeric", month: "long" })} · ${t("sv.summary", { n: s.lessons, p: s.participants })} · ${t("sv.month.util", { pct: s.utilisation })}`
}
</script>

<template>
  <div class="space-y-2">
    <p class="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span class="inline-flex items-center gap-1"><span class="h-1.5 w-4 rounded-full bg-primary" />≤ 60%</span>
      <span class="inline-flex items-center gap-1"><span class="h-1.5 w-4 rounded-full bg-warning" />≤ 85%</span>
      <span class="inline-flex items-center gap-1"><span class="h-1.5 w-4 rounded-full bg-destructive" />&gt; 85%</span>
      <InfoHint :text="t('sv.month.legendHint')" />
    </p>

    <!-- desktop calendar -->
    <div class="hidden overflow-hidden rounded-lg border bg-card md:block">
      <div class="grid grid-cols-7 border-b bg-muted/40">
        <div v-for="w in weekdays" :key="w" class="px-2 py-1.5 text-xs font-semibold uppercase text-muted-foreground">{{ w }}</div>
      </div>
      <div v-for="(week, wi) in weeks" :key="wi" class="grid grid-cols-7 border-b last:border-b-0">
        <button
          v-for="c in week"
          :key="c.date"
          type="button"
          :class="cn('flex min-h-[96px] flex-col gap-1 border-l p-1.5 text-left first:border-l-0 hover:bg-muted/50', !c.inMonth && 'bg-muted/20 opacity-50', c.date === todayIso && 'bg-primary/8 ring-1 ring-inset ring-primary/40')"
          :aria-label="label(c)"
          :title="label(c)"
          @click="emit('openDay', c.date)"
        >
          <span class="flex items-center gap-1">
            <span :class="cn('text-sm font-semibold tabular-nums', c.date === todayIso && 'text-primary')">{{ Number(c.date.slice(8, 10)) }}</span>
            <Tent v-if="c.summary.hasCamp" class="size-3.5 text-brand-indigo" />
            <Ban v-if="c.summary.hasBlock" class="size-3.5 text-destructive" />
            <span v-if="c.summary.offInstructors.length" class="ml-auto inline-flex items-center gap-0.5 text-[10px] text-muted-foreground"><UserX class="size-3" />{{ c.summary.offInstructors.length }}</span>
          </span>
          <template v-if="c.summary.lessons">
            <span class="text-[11px] leading-tight text-muted-foreground">{{ t("sv.month.lessons", { n: c.summary.lessons }) }} · {{ t("sv.month.people", { n: c.summary.participants }) }}</span>
            <span class="mt-auto block h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <span :class="cn('block h-full rounded-full', barTone(c.summary.utilisation))" :style="{ width: `${Math.max(3, c.summary.utilisation)}%` }" />
            </span>
            <span class="text-[10px] tabular-nums text-muted-foreground">{{ c.summary.utilisation }}%</span>
          </template>
          <span v-else-if="c.inMonth" class="text-[11px] text-muted-foreground/70">—</span>
        </button>
      </div>
    </div>

    <!-- phone list -->
    <ul class="divide-y rounded-lg border bg-card md:hidden">
      <li v-for="c in inMonth" :key="c.date">
        <button type="button" :class="cn('flex w-full items-center gap-3 px-3 py-2 text-left', c.date === todayIso && 'bg-primary/8')" @click="emit('openDay', c.date)">
          <span class="w-20 shrink-0">
            <span :class="cn('block text-sm font-semibold', c.date === todayIso && 'text-primary')">{{ day(c.date, { day: "numeric", month: "short" }) }}</span>
            <span class="block text-[11px] uppercase text-muted-foreground">{{ day(c.date, { weekday: "short" }) }}</span>
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-1 text-xs text-muted-foreground">
              {{ c.summary.lessons ? t("sv.summary", { n: c.summary.lessons, p: c.summary.participants }) : t("sv.noLessons") }}
              <Tent v-if="c.summary.hasCamp" class="size-3.5 text-brand-indigo" />
              <Ban v-if="c.summary.hasBlock" class="size-3.5 text-destructive" />
              <span v-if="c.summary.offInstructors.length" class="inline-flex items-center gap-0.5"><UserX class="size-3" />{{ c.summary.offInstructors.length }}</span>
            </span>
            <span v-if="c.summary.lessons" class="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <span :class="cn('block h-full rounded-full', barTone(c.summary.utilisation))" :style="{ width: `${Math.max(3, c.summary.utilisation)}%` }" />
            </span>
          </span>
          <span v-if="c.summary.lessons" class="w-9 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{{ c.summary.utilisation }}%</span>
        </button>
      </li>
    </ul>
  </div>
</template>
