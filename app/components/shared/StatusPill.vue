<!-- app/components/shared/StatusPill.vue -->
<!-- One badge for every status in the app (booking status, paid-by, session status…). The tone map
     keeps the same concept the same colour everywhere. -->
<script setup lang="ts">
import { computed } from "vue"
import { cn } from "@/lib/utils"
import { useI18n } from "@/composables/useI18n"

type Tone = "green" | "amber" | "red" | "blue" | "violet" | "slate" | "teal"
const TONE: Record<Tone, string> = {
  green: "bg-success/12 text-success",
  amber: "bg-warning/15 text-warning-foreground",
  red: "bg-destructive/12 text-destructive",
  blue: "bg-info/12 text-info",
  violet: "bg-rented/15 text-rented",
  slate: "bg-muted text-muted-foreground",
  teal: "bg-primary/12 text-primary",
}
// status value → [i18n key, tone]
const MAP: Record<string, [string, Tone]> = {
  booked: ["status.booked", "blue"],
  completed: ["status.completed", "green"],
  cancelled: ["status.cancelled", "slate"],
  no_show: ["status.no_show", "red"],
  scheduled: ["status.scheduled", "blue"],
  done: ["status.done", "green"],
  online: ["paid.online", "green"],
  package: ["paid.package", "teal"],
  credit: ["paid.credit", "violet"],
  cash: ["paid.cash", "green"],
  multisport: ["paid.multisport", "violet"],
  unpaid: ["paid.unpaid", "amber"],
}

const props = defineProps<{ status: string; label?: string; tone?: Tone; class?: string }>()
const { t } = useI18n()
const cfg = computed(() => {
  const m = MAP[props.status]
  return { label: props.label ?? (m ? t(m[0]) : props.status), tone: props.tone ?? m?.[1] ?? "slate" }
})
</script>

<template>
  <span :class="cn('inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium', TONE[cfg.tone], props.class)">
    <span class="size-1.5 rounded-full bg-current opacity-70" />
    {{ cfg.label }}
  </span>
</template>
