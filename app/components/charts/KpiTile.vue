<!-- app/components/charts/KpiTile.vue -->
<script setup lang="ts">
import { computed } from "vue"
import { TrendingDown, TrendingUp, Minus } from "lucide-vue-next"
import { cn } from "../../lib/utils"

/**
 * A KPI tile for the executive reports: a title, a large figure, a breakdown and the trend
 * against the preceding period. The tile is CLICKABLE for drill-through: with `clickable`
 * set it emits `select` and opens the list behind the number.
 * `value === null` means "no data source" and renders an em dash, not a zero.
 */
const props = withDefaults(
  defineProps<{
    label: string
    value: string | null
    hint?: string
    // Percentage change against the preceding period (null = no baseline).
    trend?: number | null
    // Which direction counts as good; it colours the trend. "none" is neutral.
    trendGood?: "up" | "down" | "none"
    // Extra breakdowns under the figure, each individually clickable.
    parts?: { key: string; label: string; value: string }[]
    clickable?: boolean
    tone?: "default" | "danger" | "warning"
    // A discreet label saying which period the figure covers.
    period?: string
  }>(),
  { trend: null, trendGood: "none", clickable: false, tone: "default" },
)
const emit = defineEmits<{ select: []; selectPart: [string] }>()

const trendTone = computed(() => {
  if (props.trend == null || props.trend === 0 || props.trendGood === "none") return "text-muted-foreground"
  const good = props.trend > 0 ? props.trendGood === "up" : props.trendGood === "down"
  return good ? "text-success" : "text-destructive"
})
const TrendIcon = computed(() =>
  props.trend == null || props.trend === 0 ? Minus : props.trend > 0 ? TrendingUp : TrendingDown,
)
const valueTone = computed(() =>
  props.value == null
    ? "text-muted-foreground"
    : props.tone === "danger"
      ? "text-destructive"
      : props.tone === "warning"
        ? "text-warning-foreground"
        : "",
)
</script>

<template>
  <div
    :class="
      cn(
        'rounded-lg border bg-card p-3 transition-colors',
        clickable && 'cursor-pointer hover:border-primary/50 hover:bg-accent/40',
      )
    "
    :role="clickable ? 'button' : undefined"
    :tabindex="clickable ? 0 : undefined"
    @click="clickable && emit('select')"
    @keydown.enter="clickable && emit('select')"
  >
    <div class="flex items-start justify-between gap-2">
      <p class="text-xs text-muted-foreground">{{ label }}</p>
      <!-- Which period the figure covers — discreet, top right -->
      <span v-if="period" class="shrink-0 text-[10px] leading-4 text-muted-foreground/70 tabular-nums">{{
        period
      }}</span>
    </div>
    <div class="mt-1 flex items-baseline gap-2">
      <p :class="cn('text-2xl font-bold tabular-nums', valueTone)">{{ value ?? "—" }}</p>
      <span v-if="trend != null" :class="cn('flex items-center gap-0.5 text-xs font-medium tabular-nums', trendTone)">
        <component :is="TrendIcon" class="size-3" />{{ trend > 0 ? "+" : "" }}{{ trend }}%
      </span>
    </div>
    <p v-if="hint" class="mt-1 text-[11px] leading-tight text-muted-foreground">{{ hint }}</p>
    <div v-if="parts?.length" class="mt-2 flex flex-wrap gap-x-3 gap-y-1">
      <button
        v-for="p in parts"
        :key="p.key"
        type="button"
        class="text-[11px] text-muted-foreground underline-offset-2 hover:text-primary hover:underline"
        @click.stop="emit('selectPart', p.key)"
      >
        {{ p.label }}: <span class="font-semibold tabular-nums text-foreground">{{ p.value }}</span>
      </button>
    </div>
  </div>
</template>
