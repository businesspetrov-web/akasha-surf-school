<!-- app/components/charts/BarList.vue -->
<script setup lang="ts">
import { computed } from "vue"
import { cn } from "../../lib/utils"

const props = withDefaults(
  defineProps<{
    items: { label: string; value: number; color?: string; hint?: string }[]
    format?: (v: number) => string
    class?: string
  }>(),
  { format: (v: number) => String(v) },
)

const max = computed(() => Math.max(1, ...props.items.map((i) => i.value)))
const palette = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"]
</script>

<template>
  <div :class="cn('flex flex-col gap-3', props.class)">
    <!-- The hint, when present, becomes a tooltip carrying the row's exact definition -->
    <div v-for="(it, i) in items" :key="it.label" class="group" :title="it.hint">
      <div class="mb-1 flex items-center justify-between text-sm">
        <span class="truncate text-foreground">{{ it.label }}</span>
        <span class="tabular-nums font-medium text-muted-foreground">{{ format(it.value) }}</span>
      </div>
      <div class="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div
          class="h-full rounded-full transition-all duration-700"
          :style="{ width: (it.value / max) * 100 + '%', background: it.color ?? palette[i % palette.length] }"
        />
      </div>
    </div>
  </div>
</template>
