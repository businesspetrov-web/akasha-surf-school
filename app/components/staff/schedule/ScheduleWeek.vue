<!-- app/components/staff/schedule/ScheduleWeek.vue -->
<!-- Week view: 7 day columns (Mon–Sun) × the base's opening hours. Sessions are compact blocks
     coloured by sport or by instructor (toggle), overlapping ones side by side; instructor chips
     filter; instructors on a day off show as greyed badges under the day. Click a session → the
     session sheet; click a day header → that day's board. On a phone it becomes a list per day. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Ban, Tent } from "lucide-vue-next"
import type { BaseId, SlotBlock } from "@/types/domain"
import { SPORT_COLOR } from "@/lib/domain/schedule"
import { layoutLanes, weekGrid, type WeekSession } from "@/lib/domain/workload"
import { baseOf, today } from "@/lib/domain/core"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import AppIcon from "@/components/shared/AppIcon.vue"

const props = defineProps<{ baseId: BaseId; date: string; myInstructorId: string | null }>()
const emit = defineEmits<{ openSession: [string]; openDay: [string] }>()

const dbs = useDb()
const { t, L, day } = useI18n()

const colorBy = ref<"sport" | "instructor">("sport")
const picked = ref<string[]>([])
const instructors = computed(() => dbs.db.instructors.filter((i) => i.active && i.baseIds.includes(props.baseId)))
function togglePick(id: string): void {
  picked.value = picked.value.includes(id) ? picked.value.filter((x) => x !== id) : [...picked.value, id]
}

const days = computed(() => weekGrid(dbs.db, props.baseId, props.date, picked.value.filter((id) => instructors.value.some((i) => i.id === id))))
const todayIso = computed(() => today(dbs.db))

// vertical scale
const HOUR_PX = 52
const PX = HOUR_PX / 60
const base = computed(() => baseOf(dbs.db, props.baseId))
const openMin = computed(() => toMin(base.value.open))
const closeMin = computed(() => toMin(base.value.close))
const hours = computed(() => {
  const out: string[] = []
  for (let m = openMin.value; m < closeMin.value; m += 60) out.push(fromMin(m))
  return out
})
const heightPx = computed(() => (closeMin.value - openMin.value) * PX)

const lanesByDay = computed(() => Object.fromEntries(days.value.map((d) => [d.date, layoutLanes(d.sessions.map((s) => s.session))])))

function color(ws: WeekSession): string {
  return colorBy.value === "sport" ? SPORT_COLOR[ws.session.sportId] : (ws.instructor?.color ?? "#888888")
}
function sessionStyle(date: string, ws: WeekSession): Record<string, string> {
  const s = ws.session
  const top = Math.max(0, toMin(s.start) - openMin.value) * PX
  const h = Math.max(18, Math.min(s.durationMin, closeMin.value - toMin(s.start)) * PX - 2)
  const lane = lanesByDay.value[date]?.[s.id] ?? { lane: 0, lanes: 1 }
  const w = 100 / lane.lanes
  const c = color(ws)
  return { top: `${top}px`, height: `${h}px`, left: `calc(${lane.lane * w}% + 1px)`, width: `calc(${w}% - 2px)`, background: `${c}22`, borderLeftColor: c }
}
function blockStyle(b: SlotBlock): Record<string, string> {
  const top = (toMin(b.start) - openMin.value) * PX
  return { top: `${top}px`, height: `${(toMin(b.end) - toMin(b.start)) * PX}px` }
}
function sportName(id: string): string {
  return L(dbs.db.sports.find((s) => s.id === id)?.name)
}
function sportIcon(id: string): string {
  return dbs.db.sports.find((s) => s.id === id)?.icon ?? "Waves"
}
function initials(name: string | undefined): string {
  return (name ?? "?").split(/\s+/).map((p) => p[0]).join("").slice(0, 2)
}
function tooltip(ws: WeekSession): string {
  const s = ws.session
  return `${s.start} · ${sportName(s.sportId)} · ${ws.instructor?.name ?? ""} · ${ws.participants}`
}
const legend = computed(() => {
  if (colorBy.value === "instructor") return instructors.value.map((i) => ({ id: i.id, label: i.name, color: i.color, icon: null as string | null }))
  const ids = new Set(days.value.flatMap((d) => d.sessions.map((s) => s.session.sportId)))
  return dbs.db.sports.filter((s) => ids.has(s.id)).map((s) => ({ id: s.id, label: L(s.name), color: SPORT_COLOR[s.id], icon: s.icon as string | null }))
})
</script>

<template>
  <div class="space-y-3">
    <!-- filters -->
    <div class="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        :class="cn('rounded-full border px-2.5 py-1 text-xs font-medium transition-colors', picked.length === 0 ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')"
        :aria-pressed="picked.length === 0"
        @click="picked = []"
      >
        {{ t("sv.filter.all") }}
      </button>
      <button
        v-for="i in instructors"
        :key="i.id"
        type="button"
        :class="cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors', picked.includes(i.id) ? 'border-foreground/40 bg-accent' : 'hover:bg-muted', i.id === myInstructorId && 'ring-1 ring-brand-sun')"
        :aria-pressed="picked.includes(i.id)"
        @click="togglePick(i.id)"
      >
        <span class="size-2 rounded-full" :style="{ background: i.color }" />{{ i.name.split(" ")[0] }}
      </button>
      <div class="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
        <span>{{ t("sv.colorBy") }}:</span>
        <div class="inline-flex rounded-md border p-0.5">
          <button
            v-for="k in (['sport', 'instructor'] as const)"
            :key="k"
            type="button"
            :class="cn('rounded px-2 py-0.5 font-medium', colorBy === k ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')"
            :aria-pressed="colorBy === k"
            @click="colorBy = k"
          >
            {{ t(`sv.colorBy.${k}`) }}
          </button>
        </div>
      </div>
    </div>
    <div class="flex flex-wrap gap-x-3 gap-y-1">
      <span v-for="l in legend" :key="l.id" class="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <span class="size-2.5 rounded-sm" :style="{ background: l.color }" /><AppIcon v-if="l.icon" :name="l.icon" class="size-3" />{{ l.label }}
      </span>
    </div>

    <!-- desktop grid -->
    <div class="hidden overflow-x-auto rounded-lg border bg-card md:block">
      <div class="min-w-[760px]">
        <div class="sticky top-0 z-20 flex border-b bg-card/95 backdrop-blur">
          <div class="w-12 shrink-0" />
          <div v-for="d in days" :key="d.date" :class="cn('min-w-0 flex-1 border-l', d.date === todayIso && 'bg-primary/8')">
            <button
              type="button"
              class="block w-full px-1.5 pt-1.5 text-left hover:bg-muted/60"
              :aria-label="t('sv.openDay', { date: day(d.date, { weekday: 'long', day: 'numeric', month: 'long' }) })"
              @click="emit('openDay', d.date)"
            >
              <span class="block text-[11px] uppercase text-muted-foreground">{{ day(d.date, { weekday: "short" }) }}</span>
              <span :class="cn('block text-sm font-semibold', d.date === todayIso && 'text-primary')">{{ day(d.date, { day: "numeric", month: "short" }) }}</span>
              <span class="block text-[11px] text-muted-foreground">{{ d.sessions.length ? t("sv.summary", { n: d.sessions.length, p: d.sessions.reduce((n, s) => n + s.participants, 0) }) : t("sv.noLessons") }}</span>
            </button>
            <div class="flex min-h-6 flex-wrap gap-0.5 px-1.5 pb-1.5 pt-0.5" :title="d.offInstructors.length ? t('sv.daysOffTitle', { names: d.offInstructors.map((i) => i.name).join(', ') }) : undefined">
              <span
                v-for="i in d.offInstructors"
                :key="i.id"
                class="inline-flex items-center rounded bg-muted px-1 text-[10px] font-medium text-muted-foreground line-through decoration-muted-foreground/60"
              >
                {{ initials(i.name) }}
              </span>
            </div>
          </div>
        </div>
        <div class="flex">
          <div class="w-12 shrink-0">
            <div v-for="h in hours" :key="h" class="pr-1.5 text-right text-[11px] text-muted-foreground tabular-nums" :style="{ height: `${HOUR_PX}px` }">{{ h }}</div>
          </div>
          <div v-for="d in days" :key="d.date" :class="cn('relative min-w-0 flex-1 border-l', d.date === todayIso && 'bg-primary/4')" :style="{ height: `${heightPx}px` }">
            <div v-for="h in hours" :key="h" class="border-b border-dashed border-border/60" :style="{ height: `${HOUR_PX}px` }" />
            <div
              v-for="b in d.blocks"
              :key="b.id"
              :class="cn('pointer-events-none absolute inset-x-0 z-0 border-y', b.kind === 'camp' ? 'border-brand-indigo/30 bg-brand-indigo/8' : 'border-destructive/30 bg-[repeating-linear-gradient(135deg,transparent_0_6px,color-mix(in_oklab,var(--destructive)_12%,transparent)_6px_9px)]')"
              :style="blockStyle(b)"
              :title="`${b.start}–${b.end} · ${b.reason}`"
            >
              <component :is="b.kind === 'camp' ? Tent : Ban" :class="cn('absolute right-0.5 top-0.5 size-3', b.kind === 'camp' ? 'text-brand-indigo' : 'text-destructive')" />
            </div>
            <button
              v-for="ws in d.sessions"
              :key="ws.session.id"
              type="button"
              :class="cn('absolute z-10 overflow-hidden rounded border-l-[3px] px-1 py-0.5 text-left text-[10.5px] leading-tight shadow-xs hover:z-20 hover:ring-2 hover:ring-ring/40', ws.session.instructorId === myInstructorId && 'ring-1 ring-brand-sun')"
              :style="sessionStyle(d.date, ws)"
              :title="tooltip(ws)"
              @click="emit('openSession', ws.session.id)"
            >
              <span class="flex items-center gap-0.5 font-semibold tabular-nums">
                {{ ws.session.start }}<AppIcon :name="sportIcon(ws.session.sportId)" class="size-2.5 shrink-0" />
              </span>
              <span class="block truncate">{{ ws.instructor?.name.split(" ")[0] }} · {{ ws.participants }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- phone: list per day -->
    <div class="space-y-2 md:hidden">
      <section v-for="d in days" :key="d.date" :class="cn('rounded-lg border bg-card', d.date === todayIso && 'border-primary/50')">
        <button type="button" class="flex w-full items-center gap-2 border-b px-3 py-2 text-left" @click="emit('openDay', d.date)">
          <span :class="cn('text-sm font-semibold capitalize', d.date === todayIso && 'text-primary')">{{ day(d.date, { weekday: "long", day: "numeric", month: "short" }) }}</span>
          <span class="ml-auto text-xs text-muted-foreground">{{ d.sessions.length ? t("sv.summary", { n: d.sessions.length, p: d.sessions.reduce((n, s) => n + s.participants, 0) }) : t("sv.noLessons") }}</span>
        </button>
        <div v-if="d.blocks.length || d.offInstructors.length" class="flex flex-wrap gap-1 px-3 pt-2">
          <span v-for="b in d.blocks" :key="b.id" :class="cn('inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium', b.kind === 'camp' ? 'bg-brand-indigo/10 text-brand-indigo' : 'bg-destructive/10 text-destructive')">
            <component :is="b.kind === 'camp' ? Tent : Ban" class="size-3" />{{ b.start }}–{{ b.end }} {{ b.kind === "camp" ? t("sv.camp") : t("sv.block") }}
          </span>
          <span v-for="i in d.offInstructors" :key="i.id" class="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground line-through">{{ i.name.split(" ")[0] }} · {{ t("sv.dayOff") }}</span>
        </div>
        <ul v-if="d.sessions.length" class="grid gap-1 p-2">
          <li v-for="ws in d.sessions" :key="ws.session.id">
            <button
              type="button"
              class="flex w-full items-center gap-2 rounded border-l-[3px] px-2 py-1.5 text-left text-xs hover:bg-muted"
              :style="{ borderLeftColor: color(ws), background: `${color(ws)}14` }"
              @click="emit('openSession', ws.session.id)"
            >
              <span class="w-11 shrink-0 font-semibold tabular-nums">{{ ws.session.start }}</span>
              <AppIcon :name="sportIcon(ws.session.sportId)" class="size-3.5 shrink-0" />
              <span class="min-w-0 flex-1 truncate">{{ sportName(ws.session.sportId) }} · {{ ws.instructor?.name }}</span>
              <span class="shrink-0 tabular-nums text-muted-foreground">{{ ws.participants }}</span>
            </button>
          </li>
        </ul>
        <p v-else class="px-3 py-2 text-xs text-muted-foreground">{{ t("sv.noLessons") }}</p>
      </section>
    </div>
  </div>
</template>
