<!-- app/components/staff/instructors/InstructorCard.vue -->
<!-- One instructor: status today (with lessons / hours and the current or next lesson), bases,
     sports, colour, phone, commission % per lesson type, and the 14-day days-off calendar. -->
<script setup lang="ts">
import { computed } from "vue"
import { Pencil, Phone } from "lucide-vue-next"
import type { Instructor } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { commissionOf, instructorStatus } from "@/lib/domain/instructors"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import DaysOffStrip from "./DaysOffStrip.vue"

const props = defineProps<{ instructor: Instructor }>()
defineEmits<{ commission: [id: string] }>()
const dbs = useDb()
const { t, L } = useI18n()

const st = computed(() => instructorStatus(dbs.db, props.instructor.id))
const pct = computed(() => commissionOf(props.instructor))
const isDefault = computed(() => !props.instructor.commission)
const TONE = { working: "green", "free-today": "blue", off: "amber", inactive: "slate" } as const

function sportName(id: string): string {
  return L(dbs.db.sports.find((s) => s.id === id)?.name)
}
function baseName(id: string): string {
  return L(dbs.db.bases.find((b) => b.id === id)?.name).split(" ")[0] ?? id
}
</script>

<template>
  <Card :class="cn('space-y-3 p-4', !instructor.active && 'opacity-70')">
    <div class="flex flex-wrap items-start gap-3">
      <span class="mt-1 size-3.5 shrink-0 rounded-full ring-2 ring-background" :style="{ background: instructor.color }" />
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <p class="font-semibold">{{ instructor.name }}</p>
          <StatusPill :status="st.status" :label="t(`ins.status.${st.status}`)" :tone="TONE[st.status]" />
        </div>
        <p class="mt-0.5 text-xs text-muted-foreground tabular-nums">
          <template v-if="st.lessons">{{ t("ins.todayLoad", { n: st.lessons, h: st.hours }) }}</template>
          <template v-else>{{ t("ins.todayNone") }}</template>
          <template v-if="st.current"> · {{ t("ins.nowIn", { time: st.current.start, sport: sportName(st.current.sportId) }) }}</template>
          <template v-else-if="st.next"> · {{ t("ins.nextAt", { time: st.next.start, sport: sportName(st.next.sportId) }) }}</template>
        </p>
        <div class="mt-1.5 flex flex-wrap gap-1">
          <span v-for="b in instructor.baseIds" :key="b" class="rounded bg-brand-indigo/10 px-1.5 py-0.5 text-[11px] font-medium text-brand-indigo dark:text-foreground">{{ baseName(b) }}</span>
          <span v-for="s in instructor.sports" :key="s" class="rounded bg-muted px-1.5 py-0.5 text-[11px]">{{ sportName(s) }}</span>
        </div>
      </div>
      <a v-if="instructor.phone" :href="`tel:${instructor.phone.replace(/\s/g, '')}`" class="inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium hover:bg-accent">
        <Phone class="size-3.5" /><span class="tabular-nums">{{ instructor.phone }}</span>
      </a>
    </div>

    <div class="flex flex-wrap items-center gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm">
      <span class="text-muted-foreground">{{ t("ins.commission") }}:</span>
      <span class="font-medium tabular-nums">{{ t("type.individual") }} {{ pct.individual }}%</span>
      <span class="text-muted-foreground">·</span>
      <span class="font-medium tabular-nums">{{ t("type.group") }} {{ pct.group }}%</span>
      <span v-if="isDefault" class="rounded bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground">{{ t("ins.default") }}</span>
      <Button size="icon-sm" variant="ghost" class="ml-auto" :aria-label="t('ins.commissionTitle')" @click="$emit('commission', instructor.id)"><Pencil class="size-3.5" /></Button>
    </div>

    <div class="space-y-1.5">
      <p class="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {{ t("ins.calendarTitle") }} <InfoHint :text="t('ins.calendarHint')" />
      </p>
      <DaysOffStrip :instructor-id="instructor.id" :editable="instructor.active" />
    </div>
  </Card>
</template>
