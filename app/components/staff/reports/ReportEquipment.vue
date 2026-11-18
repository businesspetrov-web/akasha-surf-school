<!-- app/components/staff/reports/ReportEquipment.vue -->
<!-- Equipment & rentals: rentals per kind/tier, rental hours, utilisation per pool, deposits taken /
     refunded / retained / held, and inventory items in repair. -->
<script setup lang="ts">
import { computed } from "vue"
import type { EquipKind, Tier } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import type { Equipment } from "@/lib/domain/reports2"
import { cn } from "@/lib/utils"

const props = defineProps<{ data: Equipment }>()
const dbs = useDb()
const { t, L, eur } = useI18n()

const kindLabel = (kind: EquipKind, tier: Tier): string => (tier ? `${t(`equip.${kind}`)} · ${t(`tier.${tier}`)}` : t(`equip.${kind}`))
const baseName = (id: string): string => L(dbs.db.bases.find((b) => b.id === id)?.name)
const depositRows = computed(() => (["taken", "refunded", "retained", "held"] as const).map((k) => ({ key: k, ...props.data.deposits[k] })))
</script>

<template>
  <div class="space-y-5">
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiTile :label="t('reports2.rentals')" :value="String(data.rentalCount)" :hint="t('reports2.rentalsHint')" />
      <KpiTile :label="t('reports2.rentalHours')" :value="`${data.rentalHours} ${t('common.hours')}`" :hint="t('reports2.rentalHoursHint')" />
      <KpiTile :label="t('reports2.depositsHeld')" :value="eur(data.deposits.held.amount)" :hint="t('reports2.depositsHeldHint', { n: data.deposits.held.count })" />
      <KpiTile :label="t('reports2.inRepair')" :value="String(data.repairQty)" :tone="data.repairQty > 0 ? 'warning' : 'default'" :hint="t('reports2.inRepairHint')" />
    </div>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card class="report-card p-0">
        <h2 class="p-5 pb-3 font-semibold">{{ t("reports2.rentalsByKind") }}</h2>
        <p v-if="data.rentals.length === 0" class="px-5 pb-6 text-sm text-muted-foreground">{{ t("reports.noBookings") }}</p>
        <div v-else class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ t("reports2.kind") }}</TableHead>
                <TableHead class="text-right">{{ t("reports2.rentals") }}</TableHead>
                <TableHead class="text-right">{{ t("reports2.items") }}</TableHead>
                <TableHead class="text-right">{{ t("reports2.itemHours") }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="r in data.rentals" :key="`${r.kind}-${r.tier}`">
                <TableCell>{{ kindLabel(r.kind, r.tier) }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ r.rentals }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ r.items }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ r.hours }}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </Card>

      <Card class="report-card p-0">
        <div class="flex items-center justify-between p-5 pb-3">
          <h2 class="font-semibold">{{ t("reports2.deposits") }}</h2>
          <InfoHint :text="t('reports2.depositsHint')" />
        </div>
        <div class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ t("common.status") }}</TableHead>
                <TableHead class="text-right">{{ t("reports2.count") }}</TableHead>
                <TableHead class="text-right">{{ t("common.amount") }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="d in depositRows" :key="d.key">
                <TableCell>{{ t(`reports2.dep.${d.key}`) }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ d.count }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ eur(d.amount) }}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>

    <Card class="report-card p-0">
      <div class="flex items-center justify-between p-5 pb-3">
        <h2 class="font-semibold">{{ t("reports2.utilisation") }}</h2>
        <InfoHint :text="t('reports2.utilisationHint')" />
      </div>
      <div class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("reports2.pool") }}</TableHead>
              <TableHead class="text-right">{{ t("reports2.qty") }}</TableHead>
              <TableHead class="text-right">{{ t("reports2.itemHours") }}</TableHead>
              <TableHead class="min-w-32">{{ t("reports2.utilisationCol") }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="p in data.pools" :key="p.poolId">
              <TableCell>
                <p class="font-medium">{{ kindLabel(p.kind, p.tier) }}</p>
                <p class="text-xs text-muted-foreground">{{ baseName(p.baseId) }}</p>
              </TableCell>
              <TableCell class="text-right tabular-nums">{{ p.qty }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ p.usedHours }} / {{ p.capacityHours }}</TableCell>
              <TableCell>
                <div class="flex items-center gap-2">
                  <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div class="h-full rounded-full bg-primary" :style="{ width: Math.min(100, p.utilisation) + '%' }" />
                  </div>
                  <span class="w-12 text-right text-xs tabular-nums">{{ p.utilisation }}%</span>
                </div>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </Card>

    <Card class="report-card p-0">
      <h2 class="p-5 pb-3 font-semibold">{{ t("reports2.repairList") }}</h2>
      <p v-if="data.repair.length === 0" class="px-5 pb-6 text-sm text-muted-foreground">{{ t("reports2.noRepair") }}</p>
      <div v-else class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("common.name") }}</TableHead>
              <TableHead>{{ t("reports2.size") }}</TableHead>
              <TableHead>{{ t("common.base") }}</TableHead>
              <TableHead class="text-right">{{ t("reports2.qty") }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="i in data.repair" :key="i.id">
              <TableCell>
                <p class="font-medium">{{ i.name }}</p>
                <p v-if="i.note" class="text-xs text-muted-foreground">{{ i.note }}</p>
              </TableCell>
              <TableCell>{{ i.size || "—" }}</TableCell>
              <TableCell>{{ baseName(i.baseId) }}</TableCell>
              <TableCell :class="cn('text-right tabular-nums', 'text-destructive')">{{ i.qty }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </Card>
  </div>
</template>
