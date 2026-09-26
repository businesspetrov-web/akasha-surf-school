<!-- app/components/umbrellas/BeachMap.vue -->
<!-- The umbrella zone at Perla as a plan: sea at the top, the numbered spots on the sand (row 1
     closest to the water), the base at the back. Used by reception (states) and by the public site
     (free / taken only). DEMO PLACEHOLDER layout until the school sends the numbered plan. -->
<script setup lang="ts">
import { computed } from "vue"
import { Check, Tent, Umbrella } from "lucide-vue-next"
import type { UmbrellaSpot } from "@/types/domain"
import type { SpotState } from "@/lib/domain/umbrellas"
import { useI18n } from "@/composables/useI18n"
import { cn } from "@/lib/utils"

const props = withDefaults(
  defineProps<{
    spots: UmbrellaSpot[]
    states: Record<string, SpotState>
    selected?: string | null
    publicMode?: boolean
    captions?: Record<string, string>
  }>(),
  { selected: null, publicMode: false, captions: () => ({}) },
)
const emit = defineEmits<{ select: [spotId: string] }>()
const { t, eur } = useI18n()

const cols = computed(() => Math.max(1, ...props.spots.map((s) => s.col)))
// Rows with fewer spots (the shades) are centred.
const placed = computed(() => {
  const perRow = new Map<number, number>()
  for (const s of props.spots) perRow.set(s.row, Math.max(perRow.get(s.row) ?? 0, s.col))
  return [...props.spots]
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map((s) => ({ s, col: s.col + Math.floor((cols.value - (perRow.get(s.row) ?? cols.value)) / 2) }))
})

const STAFF_TONE: Record<SpotState, string> = {
  free: "border-emerald-500/60 bg-white/90 text-emerald-700 hover:bg-white",
  reserved: "border-info bg-info text-white",
  late: "border-warning bg-warning text-warning-foreground",
  occupied: "border-rented bg-rented text-white",
  paid: "border-success bg-success text-white",
}
function tone(state: SpotState): string {
  if (!props.publicMode) return STAFF_TONE[state]
  return state === "free" ? STAFF_TONE.free : "border-slate-300 bg-slate-200/80 text-slate-400 cursor-not-allowed"
}
const legend = computed<{ state: SpotState; cls: string }[]>(() =>
  props.publicMode
    ? [
        { state: "free", cls: "bg-white border-emerald-500/60" },
        { state: "reserved", cls: "bg-slate-200 border-slate-300" },
      ]
    : (["free", "reserved", "late", "occupied", "paid"] as SpotState[]).map((s) => ({ state: s, cls: STAFF_TONE[s] })),
)
function legendLabel(s: SpotState): string {
  return props.publicMode ? t(s === "free" ? "umb.pubFree" : "umb.pubTaken") : t(`umb.state.${s}`)
}
</script>

<template>
  <div class="overflow-hidden rounded-2xl border shadow-sm">
    <!-- the sea -->
    <div class="relative h-20 overflow-hidden bg-gradient-to-b from-[#1d5f86] via-[#2a8fb0] to-[#5fc3cf] sm:h-24">
      <svg class="absolute inset-x-0 top-3 h-6 w-[200%] animate-[umb-drift_18s_linear_infinite] opacity-30" viewBox="0 0 1200 24" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 12 Q 50 0 100 12 T 200 12 T 300 12 T 400 12 T 500 12 T 600 12 T 700 12 T 800 12 T 900 12 T 1000 12 T 1100 12 T 1200 12" fill="none" stroke="white" stroke-width="2" />
      </svg>
      <svg class="absolute inset-x-0 top-9 h-6 w-[200%] animate-[umb-drift_26s_linear_infinite_reverse] opacity-25" viewBox="0 0 1200 24" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 12 Q 75 2 150 12 T 300 12 T 450 12 T 600 12 T 750 12 T 900 12 T 1050 12 T 1200 12" fill="none" stroke="white" stroke-width="2" />
      </svg>
      <span class="absolute left-3 top-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/80">{{ t("umb.sea") }}</span>
      <!-- the shoreline -->
      <svg class="absolute inset-x-0 -bottom-px h-7 w-full" viewBox="0 0 400 28" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 14 C 40 4, 80 24, 120 14 S 200 4, 240 14 S 320 24, 360 12 S 400 10, 400 10 L 400 28 L 0 28 Z" fill="rgba(255,255,255,0.55)" />
        <path d="M0 18 C 50 10, 90 26, 140 18 S 230 10, 280 18 S 360 26, 400 16 L 400 28 L 0 28 Z" fill="#f4e4bd" />
      </svg>
    </div>

    <!-- the sand -->
    <div class="bg-gradient-to-b from-[#f4e4bd] to-[#ecd49c] px-2 pb-3 pt-2 sm:px-5 sm:pb-5">
      <div class="grid gap-2 sm:gap-3" :style="{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }">
        <button
          v-for="p in placed"
          :key="p.s.id"
          type="button"
          :style="{ gridRow: p.s.row, gridColumn: p.col }"
          :disabled="publicMode && states[p.s.id] !== 'free'"
          :aria-pressed="selected === p.s.id"
          :aria-label="`${t(p.s.kind === 'set' ? 'umb.set' : 'umb.shade')} ${p.s.number} · ${legendLabel(states[p.s.id] ?? 'free')}`"
          :class="
            cn(
              'relative flex aspect-square min-h-14 flex-col items-center justify-center rounded-xl border-2 p-1 shadow-sm transition-all active:scale-95',
              p.s.kind === 'shade' && 'rounded-t-[1.25rem]',
              tone(states[p.s.id] ?? 'free'),
              selected === p.s.id && 'ring-4 ring-brand-indigo ring-offset-2 ring-offset-[#f0dcac]',
            )
          "
          @click="emit('select', p.s.id)"
        >
          <component :is="p.s.kind === 'set' ? Umbrella : Tent" class="size-5 sm:size-6" />
          <span class="text-sm font-extrabold leading-none tabular-nums sm:text-base">{{ p.s.number }}</span>
          <span v-if="!publicMode && captions[p.s.id]" class="mt-0.5 hidden w-full truncate text-center text-[10px] font-medium leading-tight sm:block">{{ captions[p.s.id] }}</span>
          <span v-if="publicMode" class="text-[10px] font-medium opacity-80">{{ eur(p.s.price) }}</span>
          <Check v-if="selected === p.s.id" class="absolute -right-1.5 -top-1.5 size-5 rounded-full bg-brand-indigo p-0.5 text-white" />
        </button>
      </div>
      <div class="mt-3 flex items-center justify-between gap-2">
        <div class="flex flex-wrap gap-x-3 gap-y-1">
          <span v-for="l in legend" :key="l.state" class="inline-flex items-center gap-1 text-[11px] font-medium text-[#6b5424]">
            <span :class="cn('size-3 rounded border-2', l.cls)" />{{ legendLabel(l.state) }}
          </span>
        </div>
        <span class="shrink-0 rounded-md bg-brand-indigo px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-white">{{ t("umb.base") }}</span>
      </div>
    </div>
  </div>
</template>

<style>
@keyframes umb-drift {
  from { transform: translateX(0); }
  to { transform: translateX(-50%); }
}
@media (prefers-reduced-motion: reduce) {
  [class*="umb-drift"] { animation: none !important; }
}
</style>
