<!-- app/components/staff/settings/InventorySettings.vue -->
<!-- Equipment pools per base. Demo values until the school sends the real inventory. -->
<script setup lang="ts">
import { TriangleAlert } from "lucide-vue-next"
import { Card } from "@/components/ui/card"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { setPoolQty } from "@/lib/domain/settings"

const dbs = useDb()
const run = useRun()
const { t, L } = useI18n()

function save(poolId: string, v: number): void {
  run((db, actor) => setPoolQty(db, actor, poolId, v), "common.saved")
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 p-3 text-sm">
      <TriangleAlert class="mt-0.5 size-4 shrink-0 text-warning-foreground" />
      <p>{{ t("settings.inventoryDemo") }}</p>
    </div>
    <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card v-for="b in dbs.db.bases" :key="b.id" class="p-0">
        <h3 class="p-4 pb-2 font-semibold">{{ L(b.name) }}</h3>
        <ul class="divide-y">
          <li v-for="p in dbs.db.pools.filter((x) => x.baseId === b.id)" :key="p.id" class="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span class="min-w-0">
              <span class="block">{{ t(`equip.${p.kind}`) }}</span>
              <span v-if="p.tier" class="block text-xs text-muted-foreground">{{ t(`tier.${p.tier}`) }}</span>
            </span>
            <NumberCell :value="p.qty" integer :suffix="t('settings.pcs')" :label="t(`equip.${p.kind}`)" @commit="(v) => save(p.id, v)" />
          </li>
        </ul>
      </Card>
    </div>
    <p class="text-xs text-muted-foreground">{{ t("settings.inventoryHelp") }}</p>
  </div>
</template>
