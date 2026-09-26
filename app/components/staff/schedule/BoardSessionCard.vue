<!-- app/components/staff/schedule/BoardSessionCard.vue -->
<!-- One session on the day board: sport colour + icon, time, level, type, seats/capacity, names,
     paid state (only when the viewer may see it), "instructor to confirm" and weather flags. -->
<script setup lang="ts">
import { computed } from "vue"
import { BadgeAlert, CloudRain, Users } from "lucide-vue-next"
import type { BoardSession } from "@/lib/domain/schedule"
import { SPORT_COLOR } from "@/lib/domain/schedule"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import AppIcon from "@/components/shared/AppIcon.vue"

const props = withDefaults(defineProps<{ item: BoardSession; showPaid: boolean; compact?: boolean; mine?: boolean }>(), { compact: false, mine: false })
defineEmits<{ open: [] }>()

const dbs = useDb()
const { t, L } = useI18n()

const s = computed(() => props.item.session)
const sport = computed(() => dbs.db.sports.find((x) => x.id === s.value.sportId))
const color = computed(() => SPORT_COLOR[s.value.sportId])
const end = computed(() => fromMin(toMin(s.value.start) + s.value.durationMin))
const names = computed(() =>
  props.item.bookings
    .filter((b) => b.status !== "cancelled")
    .flatMap((b) => b.participants.map((p) => p.name.split(" ")[0]))
    .join(", "),
)
const full = computed(() => props.item.seats >= props.item.capacity)
const done = computed(() => s.value.status === "done")
const noShows = computed(() => props.item.bookings.filter((b) => b.status === "no_show").length)
const PAID_TONE: Record<string, string> = {
  paid: "bg-success/15 text-success",
  partial: "bg-warning/20 text-warning-foreground",
  unpaid: "bg-warning/20 text-warning-foreground",
  none: "bg-muted text-muted-foreground",
}
</script>

<template>
  <button
    type="button"
    :class="
      cn(
        'group flex h-full w-full flex-col overflow-hidden rounded-md border-l-4 bg-card px-1.5 py-1 text-left text-[11px] leading-tight shadow-sm ring-1 ring-border transition hover:z-10 hover:shadow-md hover:ring-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        done && 'opacity-60',
        mine && 'ring-2 ring-brand-sun',
      )
    "
    :style="{ borderLeftColor: color, background: `color-mix(in srgb, ${color} 10%, var(--card))` }"
    :aria-label="`${L(sport?.name)} ${s.start}`"
    @click="$emit('open')"
  >
    <span class="flex items-center gap-1 font-semibold text-foreground">
      <AppIcon :name="sport?.icon ?? ''" class="size-3 shrink-0" :style="{ color }" />
      <span class="truncate">{{ L(sport?.name) }}</span>
      <span class="ml-auto shrink-0 tabular-nums text-muted-foreground">{{ s.start }}–{{ end }}</span>
    </span>
    <span class="mt-0.5 flex items-center gap-1 text-muted-foreground">
      <span class="truncate">{{ t(`level.${s.level}`) }} · {{ t(`type.${s.type}`) }}</span>
      <span :class="cn('ml-auto inline-flex shrink-0 items-center gap-0.5 tabular-nums', full && 'font-semibold text-foreground')"><Users class="size-3" />{{ item.seats }}/{{ item.capacity }}</span>
    </span>
    <span v-if="!compact || item.lengthMin > 60" class="mt-0.5 truncate text-foreground/80">{{ names || "—" }}</span>
    <span class="mt-auto flex flex-wrap items-center gap-1 pt-0.5">
      <span v-if="showPaid && item.paid !== 'none'" :class="cn('rounded px-1 text-[10px] font-medium', PAID_TONE[item.paid])">{{ t(`sc.paidState.${item.paid}`) }}</span>
      <span v-if="done" class="rounded bg-success/15 px-1 text-[10px] font-medium text-success">{{ t("status.done") }}</span>
      <span v-if="noShows" class="rounded bg-destructive/12 px-1 text-[10px] font-medium text-destructive">{{ t("status.no_show") }} ×{{ noShows }}</span>
      <span v-if="item.pendingConfirm" class="inline-flex items-center gap-0.5 rounded bg-warning/25 px-1 text-[10px] font-semibold text-warning-foreground" :title="t('sc.flag.toConfirm')"><BadgeAlert class="size-3" />{{ t("sc.flag.confirmShort") }}</span>
      <span v-if="s.note" class="inline-flex min-w-0 items-center gap-0.5 rounded bg-info/12 px-1 text-[10px] text-info" :title="s.note"><CloudRain class="size-3 shrink-0" /><span class="truncate">{{ s.note }}</span></span>
    </span>
  </button>
</template>
