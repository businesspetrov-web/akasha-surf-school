<!-- app/components/charts/TrendAreaChart.vue -->
<script setup lang="ts">
import { computed } from "vue"

const props = withDefaults(
  defineProps<{ data: number[]; labels?: string[]; height?: number; stroke?: string; class?: string }>(),
  { height: 220, stroke: "var(--chart-1)" },
)

const W = 520
const PAD = { top: 16, right: 12, bottom: 24, left: 12 }
const innerH = computed(() => props.height - PAD.top - PAD.bottom)
const innerW = W - PAD.left - PAD.right

const geom = computed(() => {
  const d = props.data
  if (!d.length) return { line: "", area: "", pts: [] as { x: number; y: number; v: number }[] }
  const min = Math.min(...d, 0)
  const max = Math.max(...d) || 1
  const range = max - min || 1
  const step = innerW / Math.max(1, d.length - 1)
  const pts = d.map((v, i) => ({
    x: PAD.left + i * step,
    y: PAD.top + innerH.value - ((v - min) / range) * innerH.value,
    v,
  }))
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")
  const area = `${line} L${pts[pts.length - 1]!.x.toFixed(1)},${PAD.top + innerH.value} L${pts[0]!.x.toFixed(1)},${PAD.top + innerH.value} Z`
  return { line, area, pts }
})
const gid = "trend-" + Math.random().toString(36).slice(2, 8)
const gridLines = computed(() => [0, 0.25, 0.5, 0.75, 1].map((f) => PAD.top + f * innerH.value))
</script>

<template>
  <svg :viewBox="`0 0 ${W} ${height}`" :class="props.class" class="w-full" :style="{ height: height + 'px' }">
    <defs>
      <linearGradient :id="gid" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="stroke" stop-opacity="0.22" />
        <stop offset="100%" :stop-color="stroke" stop-opacity="0" />
      </linearGradient>
    </defs>
    <line
      v-for="(y, i) in gridLines"
      :key="i"
      :x1="PAD.left"
      :x2="W - PAD.right"
      :y1="y"
      :y2="y"
      stroke="var(--border)"
      stroke-width="1"
      stroke-dasharray="2 4"
    />
    <path :d="geom.area" :fill="`url(#${gid})`" />
    <path
      :d="geom.line"
      fill="none"
      :stroke="stroke"
      stroke-width="2.5"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <g v-for="(p, i) in geom.pts" :key="i">
      <circle :cx="p.x" :cy="p.y" r="3" :fill="stroke" class="opacity-0 hover:opacity-100 transition-opacity" />
    </g>
    <text
      v-for="(lab, i) in labels ?? []"
      :key="'l' + i"
      :x="geom.pts[i]?.x ?? 0"
      :y="height - 6"
      text-anchor="middle"
      class="fill-muted-foreground"
      style="font-size: 10px"
    >
      {{ lab }}
    </text>
  </svg>
</template>
