<!-- app/components/staff/schedule/ScheduleBoard.vue -->
<!-- The desktop day board: a column per instructor, a row per hour. Sessions span their real length
     (60 / 90 / 180 min); blocks and camps are hatched bands across the whole board; the red line is
     "now" on the demo clock. An empty cell opens a new booking prefilled with time + instructor. -->
<script setup lang="ts">
import { computed } from "vue"
import { Plus, Tent, Ban } from "lucide-vue-next"
import type { SlotBlock } from "@/types/domain"
import type { DayBoard } from "@/lib/domain/schedule"
import { seesPaidOf } from "@/lib/domain/schedule"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import BoardSessionCard from "./BoardSessionCard.vue"

const props = defineProps<{
  board: DayBoard
  nowMin: number | null // minutes of "now" when the board shows today
  canBook: boolean
  role: "manager" | "reception" | "instructor" | "client" | null
  myInstructorId: string | null
}>()
const emit = defineEmits<{ openSession: [string]; newAt: [{ instructorId: string; start: string }]; openBlock: [SlotBlock] }>()

const dbs = useDb()
const { t, L } = useI18n()

const HOUR_PX = 76
const PX = HOUR_PX / 60
const openMin = computed(() => toMin(props.board.open))
const heightPx = computed(() => (toMin(props.board.close) - openMin.value) * PX)
const columns = computed(() => {
  // the instructor's own column first
  const cols = [...props.board.columns]
  if (props.myInstructorId) cols.sort((a, b) => Number(b.instructor.id === props.myInstructorId) - Number(a.instructor.id === props.myInstructorId))
  return cols
})
const nowTop = computed(() => (props.nowMin === null || props.nowMin < openMin.value || props.nowMin > toMin(props.board.close) ? null : (props.nowMin - openMin.value) * PX))

function blockStyle(b: SlotBlock): Record<string, string> {
  const top = (toMin(b.start) - openMin.value) * PX
  const h = (toMin(b.end) - toMin(b.start)) * PX
  return { top: `${top}px`, height: `${h}px` }
}
function blockSports(b: SlotBlock): string {
  return b.sports.length ? b.sports.map((s) => L(dbs.db.sports.find((x) => x.id === s)?.name)).join(", ") : t("sc.block.allSports")
}
// A cell is bookable when no session of the column covers it.
function cellFree(col: DayBoard["columns"][number], hour: string): boolean {
  const a = toMin(hour)
  return !col.sessions.some((s) => {
    const st = toMin(s.session.start)
    return a < st + s.lengthMin && st < a + 60
  })
}
</script>

<template>
  <div class="overflow-x-auto rounded-lg border bg-card">
    <div class="min-w-fit">
      <!-- header -->
      <div class="sticky top-0 z-20 flex border-b bg-card/95 backdrop-blur">
        <div class="w-14 shrink-0" />
        <div
          v-for="col in columns"
          :key="col.instructor.id"
          :class="cn('min-w-0 flex-[1_0_11rem] border-l px-2 py-2', col.instructor.id === myInstructorId && 'bg-brand-sun/15')"
        >
          <p class="flex items-center gap-1.5 truncate text-sm font-semibold">
            <span class="size-2.5 shrink-0 rounded-full" :style="{ background: col.instructor.color }" />
            <span class="truncate">{{ col.instructor.name }}</span>
          </p>
          <p class="truncate text-[11px] text-muted-foreground">
            {{ t("sc.board.colLoad", { n: col.sessions.length, h: Math.round((col.busyMin / 60) * 10) / 10 }) }}
            · {{ col.instructor.sports.map((s) => L(dbs.db.sports.find((x) => x.id === s)?.name)).join(", ") }}
          </p>
        </div>
      </div>

      <!-- body -->
      <div class="relative flex" :style="{ height: `${heightPx}px` }">
        <!-- time gutter -->
        <div class="relative w-14 shrink-0">
          <div
            v-for="(h, i) in board.hours"
            :key="h"
            class="absolute right-2 -translate-y-1/2 text-[11px] tabular-nums text-muted-foreground"
            :style="{ top: `${i * HOUR_PX + (i === 0 ? 8 : 0)}px` }"
          >
            {{ h }}
          </div>
        </div>

        <div class="relative flex flex-1">
          <!-- columns -->
          <div
            v-for="col in columns"
            :key="col.instructor.id"
            :class="cn('relative flex-[1_0_11rem] border-l', col.instructor.id === myInstructorId && 'bg-brand-sun/5')"
          >
            <template v-for="(h, i) in board.hours" :key="h">
              <button
                v-if="canBook && cellFree(col, h)"
                type="button"
                class="group absolute inset-x-0 flex items-center justify-center border-b border-dashed text-muted-foreground/0 transition-colors hover:bg-primary/6 hover:text-primary"
                :style="{ top: `${i * HOUR_PX}px`, height: `${HOUR_PX}px` }"
                :aria-label="t('sc.board.newAt', { time: h, name: col.instructor.name })"
                @click="emit('newAt', { instructorId: col.instructor.id, start: h })"
              >
                <span class="inline-flex items-center gap-1 text-xs font-medium opacity-0 group-hover:opacity-100"><Plus class="size-3.5" />{{ h }}</span>
              </button>
              <div v-else class="absolute inset-x-0 border-b border-dashed" :style="{ top: `${i * HOUR_PX}px`, height: `${HOUR_PX}px` }" />
            </template>
            <div
              v-for="it in col.sessions"
              :key="it.session.id"
              class="absolute inset-x-1 z-[5]"
              :style="{ top: `${it.offsetMin * PX + 1}px`, height: `${it.lengthMin * PX - 2}px` }"
            >
              <BoardSessionCard
                :item="it"
                :show-paid="seesPaidOf(role, myInstructorId, it.session)"
                :mine="!!myInstructorId && it.session.instructorId === myInstructorId"
                @open="emit('openSession', it.session.id)"
              />
            </div>
          </div>

          <!-- blocks & camps across the board -->
          <div
            v-for="b in board.blocks"
            :key="b.id"
            :class="
              cn(
                'pointer-events-none absolute inset-x-0 z-[6] flex items-start justify-center overflow-hidden border-y text-left',
                b.kind === 'camp' ? 'border-brand-indigo/40 text-brand-indigo' : 'border-destructive/40 text-destructive',
                b.sports.length && 'opacity-80',
              )
            "
            :style="{
              ...blockStyle(b),
              backgroundImage:
                b.kind === 'camp'
                  ? 'repeating-linear-gradient(135deg, color-mix(in oklch, var(--brand-indigo) 16%, transparent) 0 8px, transparent 8px 16px)'
                  : 'repeating-linear-gradient(135deg, color-mix(in oklch, var(--destructive) 14%, transparent) 0 8px, transparent 8px 16px)',
            }"
          >
            <button
              type="button"
              class="pointer-events-auto mt-1 inline-flex max-w-[90%] items-center gap-1 rounded-md bg-card/95 px-2 py-0.5 text-xs font-semibold shadow-sm ring-1 ring-current/30 hover:bg-card"
              :title="b.reason"
              @click="emit('openBlock', b)"
            >
              <component :is="b.kind === 'camp' ? Tent : Ban" class="size-3.5 shrink-0" />
              <span class="truncate">{{ b.start }}–{{ b.end }} · {{ b.kind === "camp" ? t("sc.block.camp") : t("sc.block.block") }} · {{ blockSports(b) }} · {{ b.reason }}</span>
            </button>
          </div>

          <!-- now -->
          <div v-if="nowTop !== null" class="pointer-events-none absolute inset-x-0 z-[7] border-t-2 border-destructive" :style="{ top: `${nowTop}px` }">
            <span class="absolute -left-1 -top-[5px] size-2 rounded-full bg-destructive" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
