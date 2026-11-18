<!-- app/components/staff/inventory/DepositsPanel.vue -->
<!-- Rental deposits: held now (not revenue), refunded and retained, filterable by status; a held
     deposit can be settled here as well as from the rentals board. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { HandCoins, ShieldAlert, Undo2 } from "lucide-vue-next"
import type { BaseId, Deposit } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { canHandleMoney, clientName } from "@/lib/domain/core"
import { depositsHeld, retainedAmount } from "@/lib/domain/deposits"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import DepositSettleDialog from "@/components/staff/rentals/DepositSettleDialog.vue"

const props = defineProps<{ baseId: BaseId | null }>()
const dbs = useDb()
const session = useSession()
const { t, eur, stampShort } = useI18n()

type Filter = "held" | "refunded" | "retained" | "all"
const filter = ref<Filter>("held")
const canCharge = computed(() => !!session.actor && canHandleMoney(session.actor))

const inBase = computed(() => dbs.db.deposits.filter((d) => !props.baseId || d.baseId === props.baseId))
const held = computed(() => depositsHeld(dbs.db, props.baseId))
const settled = computed(() => {
  const back = inBase.value.filter((d) => d.status === "refunded")
  const ret = inBase.value.filter((d) => d.status === "retained")
  return { refunded: back.length, refundedSum: back.reduce((n, d) => n + d.amount, 0), retained: ret.length, retainedSum: ret.reduce((n, d) => n + retainedAmount(dbs.db, d.id), 0) }
})
const list = computed(() =>
  inBase.value
    .filter((d) => filter.value === "all" || d.status === filter.value)
    .sort((a, b) => Number(b.status === "held") - Number(a.status === "held") || b.takenAt.localeCompare(a.takenAt)),
)
const code = (d: Deposit) => dbs.db.bookings.find((b) => b.id === d.bookingId)?.code ?? "—"
const TONE = { held: "amber", refunded: "green", retained: "red" } as const

const settleId = ref<string | null>(null)
const settleDeposit = computed(() => dbs.db.deposits.find((d) => d.id === settleId.value) ?? null)
const settleOpen = computed({ get: () => !!settleId.value, set: (v) => !v && (settleId.value = null) })
const FILTERS: Filter[] = ["held", "refunded", "retained", "all"]
</script>

<template>
  <div class="space-y-4">
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <StatCard :label="t('dep.statHeld', { n: held.count })" :value="eur(held.total)" :icon="HandCoins" tone="warning" :hint="t('dep.notRevenueShort')" />
      <StatCard :label="t('dep.statRefunded', { n: settled.refunded })" :value="eur(settled.refundedSum)" :icon="Undo2" tone="success" />
      <StatCard :label="t('dep.statRetained', { n: settled.retained })" :value="eur(settled.retainedSum)" :icon="ShieldAlert" tone="danger" :hint="t('dep.retainedRevenue')" />
    </div>

    <div class="flex flex-wrap gap-1.5">
      <button
        v-for="f in FILTERS"
        :key="f"
        type="button"
        :class="cn('h-9 rounded-full border px-3 text-xs font-medium', filter === f ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent')"
        @click="filter = f"
      >
        {{ f === "all" ? t("common.all") : t(`dep.status.${f}`) }}
      </button>
    </div>

    <EmptyState v-if="!list.length" :icon="HandCoins" :title="t('dep.empty')" :description="t('dep.emptyDesc')" />
    <Card v-else class="divide-y p-0">
      <div v-for="d in list" :key="d.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 p-3">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{{ clientName(dbs.db, d.clientId) }} <span class="font-normal text-muted-foreground">· {{ code(d) }}</span></p>
          <p class="text-xs text-muted-foreground tabular-nums">
            {{ t("dep.takenAt", { at: stampShort(d.takenAt), method: t(`dep.method.${d.method}`) }) }}
            <template v-if="d.settledAt"> · {{ t("dep.settledAt", { at: stampShort(d.settledAt) }) }}</template>
            <template v-if="d.note"> · {{ d.note }}</template>
          </p>
        </div>
        <span class="text-sm font-semibold tabular-nums">{{ eur(d.amount) }}</span>
        <StatusPill :status="d.status" :tone="TONE[d.status]" :label="t(`dep.status.${d.status}`)" />
        <Button v-if="d.status === 'held' && canCharge" size="sm" variant="outline" class="h-9" @click="settleId = d.id">{{ t("dep.settle") }}</Button>
      </div>
    </Card>

    <DepositSettleDialog v-model:open="settleOpen" :deposit="settleDeposit" />
  </div>
</template>
