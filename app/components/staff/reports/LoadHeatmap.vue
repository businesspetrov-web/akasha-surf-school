<!-- app/components/staff/reports/LoadHeatmap.vue -->
<!-- Load by weekday × hour as a grid of divs: the darker the cell, the more people on the water.
     Scrolls horizontally on a phone instead of squeezing the cells. -->
<script setup lang="ts">
import { computed } from "vue"
import type { Heatmap } from "@/lib/domain/reports"
import { useI18n } from "@/composables/useI18n"

const props = defineProps<{ data: Heatmap }>()
const { t } = useI18n()

function alpha(v: number): number {
  if (v <= 0 || props.data.max <= 0) return 0
  return 0.12 + 0.88 * (v / props.data.max)
}
const cols = computed(() => `3rem repeat(${props.data.hours.length}, minmax(2.1rem, 1fr))`)
</script>

<template>
  <div>
    <div class="overflow-x-auto pb-1">
      <div class="grid min-w-[26rem] gap-1" :style="{ gridTemplateColumns: cols }">
        <div />
        <div v-for="h in data.hours" :key="'h' + h" class="text-center text-[10px] tabular-nums text-muted-foreground">{{ String(h).padStart(2, "0") }}</div>
        <template v-for="r in data.rows" :key="r.weekday">
          <div class="flex items-center text-xs font-medium text-muted-foreground">{{ t(`reports.wd.${r.weekday}`) }}</div>
          <div
            v-for="(v, i) in r.cells"
            :key="i"
            class="relative flex h-8 items-center justify-center rounded text-[10px] font-medium tabular-nums"
            :style="{ background: v > 0 ? `color-mix(in oklch, var(--primary) ${Math.round(alpha(v) * 100)}%, transparent)` : 'var(--muted)' }"
            :title="`${t(`reports.wd.${r.weekday}`)} ${String(data.hours[i]).padStart(2, '0')}:00 — ${v}`"
          >
            <span :class="alpha(v) > 0.55 ? 'text-primary-foreground' : 'text-foreground/70'">{{ v || "" }}</span>
          </div>
        </template>
      </div>
    </div>
    <div class="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
      <span>{{ t("reports.heatLess") }}</span>
      <span class="h-2 w-24 rounded-full" style="background: linear-gradient(to right, color-mix(in oklch, var(--primary) 12%, transparent), var(--primary))" />
      <span>{{ t("reports.heatMore") }}</span>
    </div>
  </div>
</template>
