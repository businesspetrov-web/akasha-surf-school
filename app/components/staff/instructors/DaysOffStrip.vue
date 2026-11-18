<!-- app/components/staff/instructors/DaysOffStrip.vue -->
<!-- 14 days from today for one instructor: lesson load per day, days off marked. Clicking a day
     toggles the day off (refused with a toast when the instructor has lessons that day). -->
<script setup lang="ts">
import { computed } from "vue"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { today } from "@/lib/domain/core"
import { dayLoad, toggleDayOff } from "@/lib/domain/instructors"
import { weekday } from "@/lib/time"
import { cn } from "@/lib/utils"

const props = defineProps<{ instructorId: string; days?: number; editable?: boolean }>()
const dbs = useDb()
const run = useRun()
const { t, day } = useI18n()

const cells = computed(() => dayLoad(dbs.db, props.instructorId, today(dbs.db), props.days ?? 14))
const max = computed(() => Math.max(4, ...cells.value.map((c) => c.lessons)))

function toggle(date: string, off: boolean): void {
  if (!props.editable) return
  run((db, actor) => toggleDayOff(db, actor, props.instructorId, date), off ? "ins.dayOffRemoved" : "ins.dayOffSet")
}
</script>

<template>
  <div class="-mx-1 overflow-x-auto px-1 pb-1">
    <div class="grid min-w-[560px] gap-1" :style="{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }">
      <button
        v-for="c in cells"
        :key="c.date"
        type="button"
        :disabled="!editable"
        :title="c.off ? t('ins.offTitle', { date: day(c.date) }) : t('ins.loadTitle', { date: day(c.date), n: c.lessons, h: c.hours })"
        :aria-pressed="c.off"
        :class="
          cn(
            'flex h-16 flex-col items-center justify-between rounded-md border px-0.5 py-1 text-[11px] transition-colors',
            c.off ? 'border-dashed border-destructive/50 bg-destructive/8 text-destructive' : 'bg-background hover:bg-accent',
            c.date === today(dbs.db) && 'ring-2 ring-primary/50',
            [0, 6].includes(weekday(c.date)) && !c.off && 'bg-muted/40',
            !editable && 'cursor-default',
          )
        "
        @click="toggle(c.date, c.off)"
      >
        <span class="font-medium uppercase leading-none">{{ day(c.date, { weekday: "short" }) }}</span>
        <span class="text-sm font-semibold leading-none tabular-nums">{{ c.date.slice(8, 10) }}</span>
        <span v-if="c.off" class="leading-none">{{ t("ins.offShort") }}</span>
        <span v-else :class="cn('rounded px-1 leading-tight tabular-nums', c.lessons >= max ? 'bg-primary text-primary-foreground' : c.lessons ? 'bg-primary/15 text-primary' : 'text-muted-foreground')">
          {{ c.lessons || "–" }}
        </span>
      </button>
    </div>
  </div>
</template>
