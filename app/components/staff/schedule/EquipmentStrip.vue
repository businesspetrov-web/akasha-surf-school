<!-- app/components/staff/schedule/EquipmentStrip.vue -->
<!-- Free / total per equipment pool of the base for one selected hour (lessons + rentals + camps
     share one pool). Red when empty, amber when almost out. -->
<script setup lang="ts">
import { computed } from "vue"
import type { BaseId } from "@/types/domain"
import { equipmentAt } from "@/lib/domain/schedule"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { cn } from "@/lib/utils"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import InfoHint from "@/components/app/InfoHint.vue"

const props = defineProps<{ baseId: BaseId; date: string; hours: string[] }>()
const hour = defineModel<string>("hour", { required: true })

const dbs = useDb()
const { t } = useI18n()

const uses = computed(() => equipmentAt(dbs.db, props.baseId, props.date, hour.value, 60))
function tone(free: number, qty: number): string {
  if (free <= 0) return "border-destructive/40 bg-destructive/8 text-destructive"
  if (free / qty <= 0.2) return "border-warning/50 bg-warning/10 text-warning-foreground"
  return "bg-card"
}
</script>

<template>
  <div class="flex items-center gap-2 overflow-x-auto rounded-lg border bg-muted/30 p-2 sm:flex-wrap">
    <div class="flex shrink-0 items-center gap-1.5 pr-1">
      <span class="text-xs font-semibold text-muted-foreground">{{ t("sc.equip.title") }}</span>
      <InfoHint :text="t('sc.equip.hint')" />
      <Select v-model="hour">
        <SelectTrigger class="h-7 w-[92px] bg-card text-xs"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem v-for="h in hours" :key="h" :value="h">{{ h }}</SelectItem>
        </SelectContent>
      </Select>
    </div>
    <div
      v-for="u in uses"
      :key="u.pool.id"
      :class="cn('flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md border px-2 py-1 text-xs', tone(u.free, u.pool.qty))"
      :title="`${t('sc.equip.used')}: ${u.used}`"
    >
      <span class="font-medium">{{ t(`equip.${u.pool.kind}`) }}<template v-if="u.pool.tier"> · {{ t(`sc.tier.${u.pool.tier}`) }}</template></span>
      <span class="tabular-nums font-semibold">{{ u.free }}/{{ u.pool.qty }}</span>
    </div>
  </div>
</template>
