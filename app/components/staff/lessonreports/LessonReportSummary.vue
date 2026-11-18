<!-- app/components/staff/lessonreports/LessonReportSummary.vue -->
<!-- Compact read-only view of one lesson report: actual vs booked minutes, topics, what was taught,
     level suggestions, status and — once confirmed and for money staff — the final amounts. -->
<script setup lang="ts">
import { computed } from "vue"
import { Clock, TrendingUp } from "lucide-vue-next"
import type { LessonReport } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { clientName } from "@/lib/domain/core"
import { seesMoney } from "@/lib/domain/schedule"
import { cn } from "@/lib/utils"
import StatusPill from "@/components/shared/StatusPill.vue"

const props = withDefaults(defineProps<{ report: LessonReport; compact?: boolean }>(), { compact: false })

const dbs = useDb()
const me = useSession()
const { t, eur, stampShort } = useI18n()

const s = computed(() => dbs.db.sessions.find((x) => x.id === props.report.sessionId))
const short = computed(() => !!s.value && props.report.actualMin < s.value.durationMin)
const money = computed(() => seesMoney(me.role))
const changed = computed(() => props.report.adjustments.filter((a) => a.final !== a.original))
function staffName(id: string | null): string {
  return dbs.db.staff.find((x) => x.id === id)?.name ?? "—"
}
function code(bookingId: string): string {
  return dbs.db.bookings.find((b) => b.id === bookingId)?.code ?? "—"
}
</script>

<template>
  <div class="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
    <div class="flex flex-wrap items-center gap-1.5">
      <StatusPill :status="`lr-${report.status}`" :label="t(`lr.status.${report.status}`)" :tone="report.status === 'confirmed' ? 'green' : 'amber'" />
      <span :class="cn('inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium', short ? 'bg-warning/15 text-warning-foreground' : 'bg-muted text-muted-foreground')">
        <Clock class="size-3" />{{ report.actualMin }}/{{ s?.durationMin ?? "—" }} {{ t("common.minutes") }}
      </span>
      <span class="ml-auto text-[11px] text-muted-foreground">{{ staffName(report.reportedBy) }} · {{ stampShort(report.reportedAt) }}</span>
    </div>
    <div v-if="report.topics.length" class="flex flex-wrap gap-1">
      <span v-for="k in report.topics" :key="k" class="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">{{ t(`lr.topic.${k}`) === `lr.topic.${k}` ? k : t(`lr.topic.${k}`) }}</span>
    </div>
    <p v-if="report.taught" :class="cn('text-muted-foreground', compact && 'line-clamp-2')">{{ report.taught }}</p>
    <ul v-if="report.levelSuggestions.length" class="space-y-0.5 text-xs">
      <li v-for="l in report.levelSuggestions" :key="l.clientId" class="flex items-center gap-1.5">
        <TrendingUp class="size-3 text-primary" />{{ clientName(dbs.db, l.clientId) }} → <span class="font-medium">{{ t(`level.${l.level}`) }}</span>
      </li>
    </ul>
    <template v-if="report.status === 'confirmed'">
      <ul v-if="money && changed.length" class="space-y-0.5 border-t pt-2 text-xs">
        <li v-for="a in changed" :key="a.bookingId" class="flex justify-between gap-2">
          <span>{{ code(a.bookingId) }}</span>
          <span class="tabular-nums"><span class="text-muted-foreground line-through">{{ eur(a.original) }}</span> → <span class="font-semibold">{{ eur(a.final) }}</span></span>
        </li>
      </ul>
      <p class="text-[11px] text-muted-foreground">{{ t("lr.confirmedBy", { name: staffName(report.confirmedBy), at: report.confirmedAt ? stampShort(report.confirmedAt) : "" }) }}</p>
    </template>
  </div>
</template>
