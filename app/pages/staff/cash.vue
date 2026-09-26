<!-- app/pages/staff/cash.vue -->
<!-- Cash desk & daily takings of the selected base: by source, by method, open amounts, payments and
     the day close. Reception sees today only; the manager picks any day and sees the close history. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Banknote, CircleAlert, CreditCard, HandCoins, Info, Undo2, Wallet } from "lucide-vue-next"
import type { Payment, Source } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { clientName, today } from "@/lib/domain/core"
import { closeHistory, dayCash } from "@/lib/domain/cash"
import { cn } from "@/lib/utils"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const { t, L, eur, day, dateShort, stampShort } = useI18n()

const isManager = computed(() => session.role === "manager")
const todayIso = computed(() => today(dbs.db))
const picked = ref(todayIso.value)
watch(todayIso, (v) => (picked.value = v))
// Reception always works on today; the manager may look back.
const date = computed(() => (isManager.value && picked.value && picked.value <= todayIso.value ? picked.value : todayIso.value))
const base = computed(() => dbs.db.bases.find((b) => b.id === session.baseId))

const d = computed(() => dayCash(dbs.db, session.baseId, date.value))

const SOURCES: Source[] = ["lesson", "rental", "cafe", "coworking", "umbrella", "event", "insurance"]
const sourceBars = computed(() => {
  const list = SOURCES.map((s) => ({ label: t(`source.${s}`), value: d.value.bySource[s] ?? 0 }))
  const other = d.value.bySource.other ?? 0
  if (other !== 0) list.push({ label: t("source.other"), value: other })
  return list
})
const methodDonut = computed(() =>
  [
    { label: t("method.cash"), value: d.value.cash, color: "var(--chart-2)" },
    { label: t("method.online"), value: d.value.online, color: "var(--chart-1)" },
    { label: t("method.credit"), value: d.value.credit, color: "var(--chart-5)" },
  ].filter((x) => x.value > 0),
)

// Every payment of the day at the base, refunded ones included (struck through).
const payments = computed(() =>
  dbs.db.payments
    .filter((p) => p.baseId === session.baseId && p.date === date.value)
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((p) => ({ p, who: p.clientId ? clientName(dbs.db, p.clientId) : t("cash.anonymous"), what: describe(p) })),
)
function describe(p: Payment): string {
  const srcs = new Set<string>()
  for (const id of p.entryIds) {
    const e = dbs.db.tab.find((x) => x.id === id)
    if (e) srcs.add(t(`source.${e.source}`))
  }
  return [...srcs].join(", ")
}

const openByClient = computed(() => {
  const map = new Map<string, number>()
  for (const e of dbs.db.tab) {
    if (e.date !== date.value || e.baseId !== session.baseId || e.paymentId) continue
    const k = e.clientId ?? "—"
    map.set(k, (map.get(k) ?? 0) + e.amount)
  }
  return [...map.entries()].map(([id, amount]) => ({ id, name: id === "—" ? t("cash.anonymous") : clientName(dbs.db, id), amount })).sort((a, b) => b.amount - a.amount)
})

const history = computed(() => (isManager.value ? closeHistory(dbs.db, session.baseId).filter((c) => !onlyDiff.value || c.difference !== 0) : []))
const onlyDiff = ref(false)
const diffDays = computed(() => (isManager.value ? closeHistory(dbs.db, session.baseId).filter((c) => c.difference !== 0).length : 0))

const refundOpen = ref(false)
const refundPay = ref<Payment | null>(null)
const refundWho = ref("")
function askRefund(p: Payment, who: string): void {
  refundPay.value = p
  refundWho.value = who
  refundOpen.value = true
}
function staffName(id: string): string {
  return dbs.db.staff.find((s) => s.id === id)?.name ?? id
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('cash.pageTitle')" :description="t('cash.pageDesc', { base: L(base?.name), date: day(date, { weekday: 'long', day: 'numeric', month: 'long' }) })">
      <template #actions>
        <div v-if="isManager" class="flex items-center gap-2">
          <Input v-model="picked" type="date" :max="todayIso" class="w-40" :aria-label="t('common.date')" />
          <Button v-if="date !== todayIso" variant="outline" size="sm" @click="picked = todayIso">{{ t("common.today") }}</Button>
        </div>
        <span v-else class="inline-flex items-center gap-1.5 rounded-md bg-muted px-2.5 py-1.5 text-xs text-muted-foreground">
          {{ t("cash.todayOnly") }}<InfoHint :text="t('cash.todayOnlyHint')" />
        </span>
      </template>
    </PageHeader>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard :label="t('cash.total')" :value="eur(d.total)" :icon="Wallet" />
      <StatCard :label="t('method.cash')" :value="eur(d.cash)" :icon="Banknote" tone="success" />
      <StatCard :label="t('method.online')" :value="eur(d.online)" :icon="CreditCard" tone="info" />
      <StatCard :label="t('cash.openAmounts')" :value="eur(d.open)" :icon="HandCoins" :tone="d.open > 0 ? 'warning' : 'default'" />
    </div>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Card class="p-5 lg:col-span-2">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="font-semibold">{{ t("cash.bySource") }}</h2>
          <InfoHint :text="t('cash.bySourceHint')" />
        </div>
        <BarList :items="sourceBars" :format="eur" />
      </Card>
      <Card class="p-5">
        <div class="mb-4 flex items-center justify-between">
          <h2 class="font-semibold">{{ t("cash.byMethod") }}</h2>
          <InfoHint :text="t('cash.methodsHint')" />
        </div>
        <div v-if="methodDonut.length" class="flex flex-col items-center gap-4">
          <DonutChart :data="methodDonut" :size="150">
            <template #center>
              <span class="text-[11px] text-muted-foreground">{{ t("cash.total") }}</span>
              <span class="text-lg font-bold tabular-nums">{{ eur(d.total) }}</span>
            </template>
          </DonutChart>
          <ul class="w-full space-y-1.5 text-sm">
            <li v-for="m in methodDonut" :key="m.label" class="flex items-center justify-between">
              <span class="inline-flex items-center gap-2"><span class="size-2.5 rounded-full" :style="{ background: m.color }" />{{ m.label }}</span>
              <span class="tabular-nums">{{ eur(m.value) }}</span>
            </li>
          </ul>
          <p v-if="d.credit > 0" class="text-[11px] text-muted-foreground">{{ t("cash.creditNote") }}</p>
        </div>
        <p v-else class="py-8 text-center text-sm text-muted-foreground">{{ t("cash.noPayments") }}</p>
      </Card>
    </div>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <CashCloseCard :base-id="session.baseId" :date="date" class="lg:col-span-1" />
      <Card class="p-5 lg:col-span-2">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="font-semibold">{{ t("cash.openTitle") }}</h2>
          <span class="text-sm font-semibold tabular-nums text-warning-foreground">{{ eur(d.open) }}</span>
        </div>
        <p v-if="openByClient.length === 0" class="py-6 text-center text-sm text-muted-foreground">{{ t("cash.noOpen") }}</p>
        <ul v-else class="divide-y text-sm">
          <li v-for="o in openByClient" :key="o.id" class="flex items-center justify-between py-2">
            <span class="truncate">{{ o.name }}</span>
            <span class="tabular-nums">{{ eur(o.amount) }}</span>
          </li>
        </ul>
        <p class="mt-3 text-[11px] text-muted-foreground">{{ t("cash.openHint") }}</p>
      </Card>
    </div>

    <Card class="p-0">
      <div class="flex items-center justify-between p-5 pb-3">
        <h2 class="font-semibold">{{ t("cash.payments") }} <span class="text-sm font-normal text-muted-foreground">({{ payments.length }})</span></h2>
      </div>
      <p v-if="payments.length === 0" class="px-5 pb-6 text-sm text-muted-foreground">{{ t("cash.noPayments") }}</p>
      <div v-else class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead class="w-16">{{ t("common.time") }}</TableHead>
              <TableHead>{{ t("common.client") }}</TableHead>
              <TableHead class="hidden sm:table-cell">{{ t("cash.for") }}</TableHead>
              <TableHead>{{ t("cash.method") }}</TableHead>
              <TableHead class="text-right">{{ t("common.amount") }}</TableHead>
              <TableHead v-if="isManager" class="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="x in payments" :key="x.p.id" :class="cn(x.p.refunded && 'text-muted-foreground')">
              <TableCell class="tabular-nums">{{ x.p.at.slice(11, 16) }}</TableCell>
              <TableCell class="max-w-[10rem] truncate">{{ x.who }}</TableCell>
              <TableCell class="hidden max-w-[14rem] truncate text-xs text-muted-foreground sm:table-cell">{{ x.what }}</TableCell>
              <TableCell>
                <span class="text-xs">{{ t(`method.${x.p.method}`) }}<template v-if="x.p.channel"> · {{ t(`channel.${x.p.channel}`) }}</template></span>
                <StatusPill v-if="x.p.refunded" status="refunded" :label="t('cash.refunded')" tone="red" class="ml-1" />
              </TableCell>
              <TableCell :class="cn('text-right tabular-nums font-medium', x.p.refunded && 'line-through')">{{ eur(x.p.amount) }}</TableCell>
              <TableCell v-if="isManager" class="text-right">
                <Button v-if="!x.p.refunded && x.p.method !== 'credit'" size="icon-sm" variant="ghost" :title="t('cash.refundMark')" :aria-label="t('cash.refundMark')" @click="askRefund(x.p, x.who)">
                  <Undo2 class="size-3.5" />
                </Button>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </Card>

    <Card v-if="isManager" class="p-0">
      <div class="flex flex-wrap items-center justify-between gap-2 p-5 pb-3">
        <div>
          <h2 class="font-semibold">{{ t("cash.historyTitle") }}</h2>
          <p class="text-xs text-muted-foreground">{{ t("cash.historyDesc", { n: diffDays }) }}</p>
        </div>
        <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input v-model="onlyDiff" type="checkbox" class="size-3.5 accent-[var(--primary)]" />{{ t("cash.onlyDiff") }}
        </label>
      </div>
      <p v-if="history.length === 0" class="px-5 pb-6 text-sm text-muted-foreground">{{ t("cash.noHistory") }}</p>
      <div v-else class="max-h-96 overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("common.date") }}</TableHead>
              <TableHead class="text-right">{{ t("cash.expected") }}</TableHead>
              <TableHead class="text-right">{{ t("cash.counted") }}</TableHead>
              <TableHead class="text-right">{{ t("cash.difference") }}</TableHead>
              <TableHead class="hidden md:table-cell">{{ t("common.notes") }}</TableHead>
              <TableHead class="hidden sm:table-cell">{{ t("cash.by") }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="c in history" :key="c.id" :class="cn('cursor-pointer', c.difference !== 0 && 'bg-destructive/5')" @click="picked = c.date">
              <TableCell class="tabular-nums">{{ dateShort(c.date) }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ eur(c.expected) }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ eur(c.counted) }}</TableCell>
              <TableCell :class="cn('text-right tabular-nums font-medium', c.difference < 0 && 'text-destructive', c.difference > 0 && 'text-warning-foreground')">
                <span class="inline-flex items-center gap-1"><CircleAlert v-if="c.difference !== 0" class="size-3.5" />{{ (c.difference > 0 ? "+" : "") + eur(c.difference) }}</span>
              </TableCell>
              <TableCell class="hidden max-w-[16rem] truncate text-xs md:table-cell">{{ c.note }}</TableCell>
              <TableCell class="hidden text-xs text-muted-foreground sm:table-cell">{{ staffName(c.by) }} · {{ stampShort(c.at) }}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </Card>

    <div class="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
      <Info class="mt-0.5 size-4 shrink-0 text-primary" />
      <p>{{ t("cash.rulesNote") }}</p>
    </div>

    <RefundDialog v-model:open="refundOpen" :payment="refundPay" :who="refundWho" />
  </div>
</template>
