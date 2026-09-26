<!-- app/components/staff/schedule/ScheduleAgenda.vue -->
<!-- Phone view of the day board: one compact agenda per instructor (own first), blocks on top. -->
<script setup lang="ts">
import { computed } from "vue"
import { Ban, Plus, Tent } from "lucide-vue-next"
import type { SlotBlock } from "@/types/domain"
import type { DayBoard } from "@/lib/domain/schedule"
import { seesPaidOf } from "@/lib/domain/schedule"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import BoardSessionCard from "./BoardSessionCard.vue"

const props = defineProps<{
  board: DayBoard
  canBook: boolean
  role: "manager" | "reception" | "instructor" | "client" | null
  myInstructorId: string | null
}>()
const emit = defineEmits<{ openSession: [string]; newAt: [{ instructorId: string; start: string }]; openBlock: [SlotBlock] }>()

const dbs = useDb()
const { t, L } = useI18n()

const columns = computed(() => {
  const cols = [...props.board.columns]
  if (props.myInstructorId) cols.sort((a, b) => Number(b.instructor.id === props.myInstructorId) - Number(a.instructor.id === props.myInstructorId))
  return cols
})
</script>

<template>
  <div class="space-y-3">
    <button
      v-for="b in board.blocks"
      :key="b.id"
      type="button"
      :class="cn('flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-xs font-medium', b.kind === 'camp' ? 'border-brand-indigo/30 bg-brand-indigo/8 text-brand-indigo' : 'border-destructive/30 bg-destructive/8 text-destructive')"
      @click="emit('openBlock', b)"
    >
      <component :is="b.kind === 'camp' ? Tent : Ban" class="size-4 shrink-0" />
      <span class="min-w-0">
        <span class="block font-semibold">{{ b.start }}–{{ b.end }} · {{ b.kind === "camp" ? t("sc.block.camp") : t("sc.block.block") }}</span>
        <span class="block truncate">{{ b.sports.length ? b.sports.map((s) => L(dbs.db.sports.find((x) => x.id === s)?.name)).join(", ") : t("sc.block.allSports") }} · {{ b.reason }}</span>
      </span>
    </button>

    <section v-for="col in columns" :key="col.instructor.id" :class="cn('rounded-lg border bg-card', col.instructor.id === myInstructorId && 'ring-2 ring-brand-sun')">
      <header class="flex items-center gap-2 border-b px-3 py-2">
        <span class="size-2.5 shrink-0 rounded-full" :style="{ background: col.instructor.color }" />
        <span class="truncate text-sm font-semibold">{{ col.instructor.name }}</span>
        <span class="ml-auto shrink-0 text-xs text-muted-foreground">{{ t("sc.board.colLoad", { n: col.sessions.length, h: Math.round((col.busyMin / 60) * 10) / 10 }) }}</span>
        <Button v-if="canBook" size="icon-sm" variant="ghost" :aria-label="t('sc.book.title')" @click="emit('newAt', { instructorId: col.instructor.id, start: '' })"><Plus /></Button>
      </header>
      <div v-if="col.sessions.length" class="grid gap-1.5 p-2">
        <div v-for="it in col.sessions" :key="it.session.id" class="h-[76px]">
          <BoardSessionCard
            :item="it"
            :show-paid="seesPaidOf(role, myInstructorId, it.session)"
            :mine="!!myInstructorId && it.session.instructorId === myInstructorId"
            @open="emit('openSession', it.session.id)"
          />
        </div>
      </div>
      <p v-else class="px-3 py-2 text-xs text-muted-foreground">{{ t("sc.board.freeAllDay") }}</p>
    </section>
  </div>
</template>
