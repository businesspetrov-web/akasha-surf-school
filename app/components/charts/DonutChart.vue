<!-- app/components/charts/DonutChart.vue -->
<script setup lang="ts">
import { computed } from "vue"

const props = withDefaults(
  defineProps<{ data: { label: string; value: number; color: string }[]; size?: number; thickness?: number }>(),
  { size: 160, thickness: 18 },
)

const total = computed(() => props.data.reduce((a, b) => a + b.value, 0) || 1)
const radius = computed(() => (props.size - props.thickness) / 2)
const circ = computed(() => 2 * Math.PI * radius.value)

const segments = computed(() => {
  let offset = 0
  return props.data.map((d) => {
    const frac = d.value / total.value
    const seg = {
      ...d,
      dash: frac * circ.value,
      gap: circ.value - frac * circ.value,
      offset: -offset * circ.value,
      frac,
    }
    offset += frac
    return seg
  })
})
</script>

<template>
  <div class="relative inline-flex items-center justify-center" :style="{ width: size + 'px', height: size + 'px' }">
    <svg :width="size" :height="size" :viewBox="`0 0 ${size} ${size}`" class="-rotate-90">
      <circle :cx="size / 2" :cy="size / 2" :r="radius" fill="none" stroke="var(--muted)" :stroke-width="thickness" />
      <circle
        v-for="(s, i) in segments"
        :key="i"
        :cx="size / 2"
        :cy="size / 2"
        :r="radius"
        fill="none"
        :stroke="s.color"
        :stroke-width="thickness"
        :stroke-dasharray="`${s.dash} ${s.gap}`"
        :stroke-dashoffset="s.offset"
        stroke-linecap="butt"
        class="transition-all duration-700"
      />
    </svg>
    <div class="absolute inset-0 flex flex-col items-center justify-center">
      <slot name="center" />
    </div>
  </div>
</template>
