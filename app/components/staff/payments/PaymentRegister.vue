<!-- app/components/staff/payments/PaymentRegister.vue -->
<!-- The payment register: every payment with filters (period, base, method, client), totals by
     method and a CSV export (semicolon-separated, BG headers — opens in Excel). Reception sees only
     its own base and today / this week; the manager everything. -->
<script setup lang="ts">
import { computed, reactive } from "vue"
import { Banknote, CreditCard, Download, Gift, Wallet } from "lucide-vue-next"
import type { BaseId, Payment } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { today } from "@/lib/domain/core"
import { presetRange } from "@/lib/domain/reports"
import { paymentRegister, registerTotals, toCsv } from "@/lib/domain/ledger"
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import ClientPicker from "@/components/shared/ClientPicker.vue"
import StatusPill from "@/components/shared/StatusPill.vue"

const dbs = useDb()
const me = useSession()
const { t, L, eur, dateShort } = useI18n()

const isManager = computed(() => me.role === "manager")
type Period = "today" | "week" | "month" | "season" | "custom"
const PERIODS = computed<Period[]>(() => (isManager.value ? ["today", "week", "month", "season", "custom"] : ["today", "week"]))

const f = reactive({
  period: "today" as Period,
  from: "",
  to: "",
  base: "all" as BaseId | "all",
  method: "all" as Payment["method"] | "all",
  clientId: null as string | null,
})

const range = computed(() => {
  const d = today(dbs.db)
  const s = dbs.db.settings
  const p = PERIODS.value.includes(f.period) ? f.period : "today"
  if (p === "today") return { from: d, to: d }
  if (p === "custom") return { from: f.from || d, to: f.to || d }
  return presetRange(p, d, s.seasonStart, s.seasonEnd)
})
// Reception is fixed to its own base.
const baseId = computed<BaseId | null>(() => (isManager.value ? (f.base === "all" ? null : f.base) : (me.staffUser?.baseId ?? me.baseId)))

const rows = computed(() =>
  paymentRegister(dbs.db, { from: range.value.from, to: range.value.to, baseId: baseId.value, method: f.method === "all" ? null : f.method, clientId: f.clientId }),
)
const totals = computed(() => registerTotals(rows.value))
const shown = computed(() => rows.value.slice(0, 300))

function exportCsv(): void {
  const blob = new Blob([toCsv(rows.value)], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `akasha-payments-${range.value.from}_${range.value.to}${baseId.value ? `-${baseId.value}` : ""}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const KIND_TONE = { full: "slate", partial: "amber", advance: "teal" } as const
</script>

<template>
  <div class="space-y-4">
    <Card class="gap-3 p-4">
      <div class="flex flex-wrap gap-1.5">
        <Button v-for="p in PERIODS" :key="p" size="sm" :variant="f.period === p ? 'default' : 'outline'" @click="f.period = p">{{ t(`pay.period.${p}`) }}</Button>
      </div>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <template v-if="isManager && f.period === 'custom'">
          <label class="grid gap-1 text-xs text-muted-foreground">{{ t("common.from") }}<Input v-model="f.from" type="date" /></label>
          <label class="grid gap-1 text-xs text-muted-foreground">{{ t("common.to") }}<Input v-model="f.to" type="date" :min="f.from" /></label>
        </template>
        <label v-if="isManager" class="grid gap-1 text-xs text-muted-foreground">
          {{ t("common.base") }}
          <select v-model="f.base" class="h-9 rounded-md border bg-background px-2 text-sm text-foreground">
            <option value="all">{{ t("common.all") }}</option>
            <option v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</option>
          </select>
        </label>
        <label class="grid gap-1 text-xs text-muted-foreground">
          {{ t("pay.method") }}
          <select v-model="f.method" class="h-9 rounded-md border bg-background px-2 text-sm text-foreground">
            <option value="all">{{ t("common.all") }}</option>
            <option v-for="m in ['cash', 'online', 'credit']" :key="m" :value="m">{{ t(`method.${m}`) }}</option>
          </select>
        </label>
        <div class="grid gap-1 text-xs text-muted-foreground sm:col-span-2 lg:col-span-1">
          {{ t("common.client") }}
          <ClientPicker v-model="f.clientId" />
        </div>
      </div>
      <p class="text-xs text-muted-foreground">
        {{ dateShort(range.from) }}<template v-if="range.to !== range.from"> – {{ dateShort(range.to) }}</template>
        · {{ baseId ? L(dbs.db.bases.find((b) => b.id === baseId)?.name) : t("pay.allBases") }}
      </p>
    </Card>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard :label="t('pay.reg.total')" :value="eur(totals.total)" :icon="Wallet" :hint="t('pay.reg.totalHint')" />
      <StatCard :label="t('method.cash')" :value="eur(totals.cash)" :icon="Banknote" tone="success" />
      <StatCard :label="t('method.online')" :value="eur(totals.online)" :icon="CreditCard" tone="info" />
      <StatCard :label="t('method.credit')" :value="eur(totals.credit)" :icon="Gift" />
    </div>

    <Card class="p-0">
      <div class="flex flex-wrap items-center justify-between gap-2 p-4 pb-2">
        <h2 class="font-semibold">{{ t("pay.reg.title") }} <span class="text-sm font-normal text-muted-foreground">({{ rows.length }})</span></h2>
        <Button size="sm" variant="outline" :disabled="!rows.length" @click="exportCsv"><Download />{{ t("pay.reg.csv") }}</Button>
      </div>
      <p v-if="!rows.length" class="px-4 pb-6 text-sm text-muted-foreground">{{ t("pay.reg.empty") }}</p>
      <div v-else class="max-h-[32rem] overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("common.date") }}</TableHead>
              <TableHead>{{ t("common.client") }}</TableHead>
              <TableHead class="hidden md:table-cell">{{ t("common.base") }}</TableHead>
              <TableHead>{{ t("pay.method") }}</TableHead>
              <TableHead class="hidden lg:table-cell">{{ t("pay.reg.sources") }}</TableHead>
              <TableHead class="text-right">{{ t("common.amount") }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="r in shown" :key="r.id" :class="cn(r.refunded && 'text-muted-foreground')">
              <TableCell class="whitespace-nowrap tabular-nums text-xs">{{ dateShort(r.date).slice(0, 5) }} {{ r.time }}</TableCell>
              <TableCell class="max-w-[10rem]">
                <span class="block truncate">{{ r.client || t("cash.anonymous") }}</span>
                <StatusPill v-if="r.kind !== 'full'" :status="`pay-${r.kind}`" :label="t(`pay.kind.${r.kind}`)" :tone="KIND_TONE[r.kind]" class="mt-0.5" />
              </TableCell>
              <TableCell class="hidden text-xs md:table-cell">{{ L(dbs.db.bases.find((b) => b.id === r.baseId)?.name) }}</TableCell>
              <TableCell class="text-xs">
                {{ t(`method.${r.method}`) }}<template v-if="r.channel"> · {{ t(`channel.${r.channel}`) }}</template>
                <StatusPill v-if="r.refunded" status="refunded" :label="t('cash.refunded')" tone="red" class="ml-1" />
              </TableCell>
              <TableCell class="hidden max-w-[14rem] truncate text-xs text-muted-foreground lg:table-cell">{{ r.sources.map((s) => t(`source.${s}`)).join(", ") }}</TableCell>
              <TableCell :class="cn('text-right font-medium tabular-nums', r.refunded && 'line-through')">{{ eur(r.amount) }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <p v-if="rows.length > shown.length" class="p-3 text-center text-xs text-muted-foreground">{{ t("pay.reg.more", { n: rows.length - shown.length }) }}</p>
      </div>
    </Card>
  </div>
</template>
