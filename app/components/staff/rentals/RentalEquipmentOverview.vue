<!-- app/components/staff/rentals/RentalEquipmentOverview.vue -->
<!-- Free equipment per pool of the base: now, and hour by hour for the rest of the day. Lessons,
     rentals and camps draw from the same pools, so this is the real availability. -->
<script setup lang="ts">
import { computed } from "vue"
import type { BaseId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { baseOf, nowHm, today } from "@/lib/domain/core"
import { equipmentLeft } from "@/lib/domain/availability"
import { fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

const props = defineProps<{ baseId: BaseId }>()
const dbs = useDb()
const { t } = useI18n()

const hours = computed(() => {
  const b = baseOf(dbs.db, props.baseId)
  const out: number[] = []
  for (let m = toMin(b.open); m < toMin(b.close); m += 60) out.push(m)
  return out
})

const rows = computed(() => {
  const db = dbs.db
  const date = today(db)
  const now = toMin(nowHm(db))
  return db.pools
    .filter((p) => p.baseId === props.baseId)
    .map((p) => {
      const nowFree = equipmentLeft(db, p.id, date, now, now + 1)
      const cells = hours.value.map((m) => ({ m, left: equipmentLeft(db, p.id, date, m, m + 60), past: m + 60 <= now }))
      const upcoming = cells.filter((c) => !c.past)
      const minRest = upcoming.length ? Math.min(...upcoming.map((c) => c.left)) : nowFree
      return { pool: p, nowFree, cells, minRest }
    })
})

function cellClass(left: number, qty: number, past: boolean): string {
  const r = qty > 0 ? left / qty : 0
  return cn(
    "h-5 flex-1 rounded-[3px]",
    left <= 0 ? "bg-destructive/80" : r < 0.34 ? "bg-warning" : r < 0.67 ? "bg-primary/45" : "bg-primary/20",
    past && "opacity-30",
  )
}
</script>

<template>
  <Card>
    <CardHeader class="pb-3">
      <CardTitle class="flex items-center gap-1.5 text-base">{{ t("rent.equipTitle") }} <InfoHint :text="t('rent.equipHint')" /></CardTitle>
      <CardDescription>{{ t("rent.equipDesc") }}</CardDescription>
    </CardHeader>
    <CardContent class="space-y-4">
      <div v-for="r in rows" :key="r.pool.id" class="space-y-1.5">
        <div class="flex items-baseline justify-between gap-2 text-sm">
          <span class="min-w-0 truncate font-medium">
            {{ t(`equip.${r.pool.kind}`) }}<span v-if="r.pool.tier" class="text-muted-foreground"> · {{ t(`rent.tierShort.${r.pool.tier}`) }}</span>
          </span>
          <span class="shrink-0 tabular-nums">
            <span :class="cn('text-base font-bold', r.nowFree <= 0 ? 'text-destructive' : 'text-foreground')">{{ Math.max(0, r.nowFree) }}</span>
            <span class="text-muted-foreground">/{{ r.pool.qty }}</span>
          </span>
        </div>
        <div class="flex gap-0.5" role="img" :aria-label="t('rent.minRest', { n: Math.max(0, r.minRest) })">
          <div v-for="c in r.cells" :key="c.m" :class="cellClass(c.left, r.pool.qty, c.past)" :title="`${fromMin(c.m)} · ${t('rent.freeN', { n: Math.max(0, c.left) })}`" />
        </div>
        <p class="text-[11px] text-muted-foreground">{{ t("rent.minRest", { n: Math.max(0, r.minRest) }) }}</p>
      </div>
      <div class="flex justify-between text-[10px] tabular-nums text-muted-foreground">
        <span>{{ fromMin(hours[0] ?? 540) }}</span><span>{{ fromMin((hours.at(-1) ?? 1080) + 60) }}</span>
      </div>
      <div class="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
        <span class="inline-flex items-center gap-1"><span class="size-2.5 rounded-sm bg-primary/20" />{{ t("rent.legendPlenty") }}</span>
        <span class="inline-flex items-center gap-1"><span class="size-2.5 rounded-sm bg-warning" />{{ t("rent.legendFew") }}</span>
        <span class="inline-flex items-center gap-1"><span class="size-2.5 rounded-sm bg-destructive/80" />{{ t("rent.legendNone") }}</span>
      </div>
    </CardContent>
  </Card>
</template>
