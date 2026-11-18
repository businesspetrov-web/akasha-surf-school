<!-- app/components/staff/rentals/RentalActiveCard.vue -->
<!-- One running (or later-today) rental on the live board: who, what, until when, and a countdown
     badge that turns amber 5 minutes before the end and red when overdue. -->
<script setup lang="ts">
import { computed } from "vue"
import { Clock, Hammer, HandCoins, ShieldCheck, Undo2 } from "lucide-vue-next"
import type { Booking } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { clientName, nowHm, sportOf } from "@/lib/domain/core"
import { rentalMinutesLeft } from "@/lib/domain/bookings"
import { depositOf } from "@/lib/domain/deposits"
import { fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"

const props = defineProps<{ booking: Booking; canCharge: boolean }>()
defineEmits<{ return: [id: string]; damage: [id: string] }>()
const dbs = useDb()
const { t, L, eur } = useI18n()
const deposit = computed(() => depositOf(dbs.db, props.booking.id))

const sport = computed(() => sportOf(dbs.db, props.booking.sportId))
const left = computed(() => rentalMinutesLeft(dbs.db, props.booking))
const notStarted = computed(() => toMin(props.booking.start) > toMin(nowHm(dbs.db)))
const end = computed(() => (props.booking.durationMin === null ? null : fromMin(toMin(props.booking.start) + props.booking.durationMin)))
const elapsed = computed(() => Math.max(0, toMin(nowHm(dbs.db)) - toMin(props.booking.start)))

function dur(min: number): string {
  const m = Math.abs(min)
  const h = Math.floor(m / 60)
  return h > 0 ? `${h}${t("common.hours")} ${m % 60}${t("common.minutes")}` : `${m} ${t("common.minutes")}`
}

const badge = computed(() => {
  if (notStarted.value) return { text: t("rent.startsAt", { time: props.booking.start }), cls: "bg-info/12 text-info" }
  if (left.value === null) return { text: t("rent.openRunning", { time: dur(elapsed.value), hours: Math.max(1, Math.ceil(Math.max(1, elapsed.value) / 60)) }), cls: "bg-rented/15 text-rented" }
  if (left.value <= 0) return { text: t("rent.overdue", { time: dur(left.value) }), cls: "bg-destructive text-white" }
  if (left.value <= 5) return { text: t("rent.endsSoon", { min: left.value }), cls: "bg-warning text-warning-foreground animate-pulse" }
  return { text: t("rent.left", { time: dur(left.value) }), cls: "bg-success/12 text-success" }
})

const equipLabel = computed(() =>
  props.booking.equipment
    .map((u) => {
      const p = dbs.db.pools.find((x) => x.id === u.poolId)
      return p ? `${t(`equip.${p.kind}`)}${p.tier ? ` (${t(`rent.tierShort.${p.tier}`)})` : ""} × ${u.qty}` : ""
    })
    .filter(Boolean)
    .join(" + "),
)
</script>

<template>
  <Card
    :class="
      cn(
        'flex flex-col gap-3 p-4 transition-colors',
        left !== null && left <= 0 && !notStarted && 'border-destructive/60 bg-destructive/5',
        left !== null && left > 0 && left <= 5 && 'border-warning/70 bg-warning/5',
      )
    "
  >
    <div class="flex items-start justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2.5">
        <div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <AppIcon :name="sport.icon" class="size-5" />
        </div>
        <div class="min-w-0">
          <p class="truncate font-semibold">{{ clientName(dbs.db, booking.clientId) }}</p>
          <p class="truncate text-xs text-muted-foreground">{{ booking.code }} · {{ L(sport.name) }} × {{ booking.seats }}</p>
        </div>
      </div>
      <span :class="cn('shrink-0 rounded-md px-2 py-1 text-xs font-semibold tabular-nums', badge.cls)">{{ badge.text }}</span>
    </div>

    <div class="space-y-1 text-sm">
      <p class="flex items-center gap-1.5 text-muted-foreground">
        <Clock class="size-3.5" />
        <span class="tabular-nums text-foreground">{{ booking.start }} – {{ end ?? "…" }}</span>
        <span v-if="booking.durationMin === null" class="text-xs">({{ t("rent.modeOpen") }})</span>
      </p>
      <p class="truncate text-xs text-muted-foreground">{{ equipLabel }}</p>
      <div class="flex flex-wrap items-center gap-1.5 pt-0.5">
        <StatusPill :status="booking.paidBy" />
        <span v-if="booking.insurance" class="inline-flex items-center gap-1 rounded-md bg-primary/12 px-2 py-0.5 text-xs font-medium text-primary"><ShieldCheck class="size-3" />{{ t("rent.insured") }}</span>
        <span v-else class="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{{ t("rent.noInsurance") }}</span>
        <span v-if="deposit?.status === 'held'" class="inline-flex items-center gap-1 rounded-md bg-brand-sun/25 px-2 py-0.5 text-xs font-medium text-foreground" :title="t('dep.notRevenue')">
          <HandCoins class="size-3" />{{ t("dep.badge", { amount: eur(deposit.amount) }) }}
        </span>
        <span v-else class="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">{{ t("dep.noneShort") }}</span>
      </div>
    </div>

    <div class="mt-auto flex gap-2">
      <Button class="h-10 flex-1" @click="$emit('return', booking.id)"><Undo2 class="size-4" />{{ t("rent.return") }}</Button>
      <Button v-if="canCharge" variant="outline" class="h-10" :title="t('rent.damage')" @click="$emit('damage', booking.id)">
        <Hammer class="size-4" /><span class="sr-only sm:not-sr-only">{{ t("rent.damageShort") }}</span>
      </Button>
    </div>
  </Card>
</template>
