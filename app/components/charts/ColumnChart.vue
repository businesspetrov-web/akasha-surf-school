<!-- app/components/charts/ColumnChart.vue -->
<script setup lang="ts">
import { computed } from "vue"

const props = withDefaults(
  defineProps<{ data: number[]; labels?: string[]; height?: number; color?: string; class?: string }>(),
  { height: 180, color: "var(--chart-1)" },
)

const max = computed(() => Math.max(1, ...props.data))
</script>

<template>
  <div :class="props.class" class="flex items-end gap-1.5" :style="{ height: height + 'px' }">
    <div v-for="(v, i) in data" :key="i" class="group flex flex-1 flex-col items-center justify-end gap-1">
      <div
        class="w-full rounded-t-sm transition-all duration-700 group-hover:opacity-80"
        :style="{ height: (v / max) * (height - 22) + 'px', background: color, minHeight: '3px' }"
      />
      <span v-if="labels" class="text-[10px] text-muted-foreground">{{ labels[i] }}</span>
    </div>
  </div>
</template>
