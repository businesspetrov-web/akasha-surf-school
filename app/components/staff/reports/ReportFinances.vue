<!-- app/components/staff/reports/ReportFinances.vue -->
<!-- Finances: payments received vs outstanding charges in the period, totals by method and channel,
     money on account (advances) and rental deposits held (not revenue). -->
<script setup lang="ts">
import { computed } from "vue"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useI18n } from "@/composables/useI18n"
import { money } from "@/lib/domain/core"
import type { Finances } from "@/lib/domain/reports2"

const props = defineProps<{ data: Finances }>()
const { t, eur } = useI18n()

const methods = computed(() => props.data.byMethod.filter((m) => m.amount !== 0 || m.count > 0))
const methodTotal = computed(() => money(props.data.byMethod.reduce((s, m) => s + m.amount, 0)))
const methodCount = computed(() => props.data.byMethod.reduce((s, m) => s + m.count, 0))
const collected = computed(() => {
  const all = props.data.received + props.data.outstanding
  return all > 0 ? Math.round((props.data.received / all) * 100) : 0
})
</script>

<template>
  <div class="space-y-5">
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <KpiTile :label="t('reports2.received')" :value="eur(data.received)" :hint="t('reports2.receivedHint')" />
      <KpiTile
        :label="t('reports2.outstanding')"
        :value="eur(data.outstanding)"
        :tone="data.outstanding > 0 ? 'warning' : 'default'"
        :hint="t('reports2.outstandingHint', { n: data.outstandingClients, anon: eur(data.outstandingAnonymous) })"
      />
      <KpiTile :label="t('reports2.onAccount')" :value="eur(data.onAccount)" :hint="t('reports2.onAccountHint', { n: data.onAccountClients })" />
      <KpiTile :label="t('reports2.depositsHeld')" :value="eur(data.depositsHeld)" :hint="t('reports2.depositsHeldHint', { n: data.depositsHeldCount })" />
    </div>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card class="report-card p-5">
        <div class="mb-4 flex items-center justify-between gap-2">
          <h2 class="font-semibold">{{ t("reports2.receivedVsOutstanding") }}</h2>
          <InfoHint :text="t('reports2.receivedVsOutstandingHint')" />
        </div>
        <BarList
          :items="[
            { label: t('reports2.received'), value: data.received },
            { label: t('reports2.outstanding'), value: Math.max(0, data.outstanding) },
          ]"
          :format="eur"
        />
        <p class="mt-4 text-sm text-muted-foreground">{{ t("reports2.collectedShare", { pct: collected }) }}</p>
      </Card>

      <Card class="report-card p-0">
        <div class="flex items-center justify-between p-5 pb-3">
          <h2 class="font-semibold">{{ t("reports2.byMethod") }}</h2>
          <InfoHint :text="t('reports2.byMethodHint')" />
        </div>
        <p v-if="methods.length === 0" class="px-5 pb-6 text-sm text-muted-foreground">{{ t("reports.noRevenue") }}</p>
        <div v-else class="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ t("reports2.method") }}</TableHead>
                <TableHead class="text-right">{{ t("reports2.count") }}</TableHead>
                <TableHead class="text-right">{{ t("common.amount") }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="m in methods" :key="m.key">
                <TableCell>{{ t(`reports2.m.${m.key}`) }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ m.count }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ eur(m.amount) }}</TableCell>
              </TableRow>
              <TableRow class="bg-muted/40 font-semibold">
                <TableCell>{{ t("common.total") }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ methodCount }}</TableCell>
                <TableCell class="text-right tabular-nums">{{ eur(methodTotal) }}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </Card>
    </div>
  </div>
</template>
