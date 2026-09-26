<!-- app/components/charts/Sparkline.vue -->
<script setup lang="ts">
import { computed } from "vue"

const props = withDefaults(
  defineProps<{ data: number[]; height?: number; stroke?: string; fill?: boolean; class?: string }>(),
  { height: 40, stroke: "var(--primary)", fill: true },
)

const W = 100
const path = computed(() => {
  const d = props.data
  if (!d.length) return { line: "", area: "" }
  const min = Math.min(...d)
  const max = Math.max(...d)
  const range = max - min || 1
  const step = W / Math.max(1, d.length - 1)
  const pts = d.map((v, i) => [i * step, props.height - ((v - min) / range) * (props.height - 4) - 2])
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0]!.toFixed(2)},${p[1]!.toFixed(2)}`).join(" ")
  const area = `${line} L${W},${props.height} L0,${props.height} Z`
  return { line, area }
})
const gid = computed(() => "spk-" + Math.random().toString(36).slice(2, 8))
</script>

<template>
  <svg
    :viewBox="`0 0 ${W} ${height}`"
    preserveAspectRatio="none"
    :class="props.class"
    :style="{ height: height + 'px', width: '100%' }"
  >
    <defs>
      <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="stroke" stop-opacity="0.28" />
        <stop offset="100%" :stop-color="stroke" stop-opacity="0" />
      </linearGradient>
    </defs>
    <path v-if="fill" :d="path.area" :fill="`url(#${gid})`" />
    <path
      :d="path.line"
      fill="none"
      :stroke="stroke"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      vector-effect="non-scaling-stroke"
    />
  </svg>
</template>
