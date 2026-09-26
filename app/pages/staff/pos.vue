<!-- app/pages/staff/pos.vue -->
<!-- Café & tabs: tap the menu into a cart, sell anonymously for cash or onto a client's single
     running tab; the base's open tabs with old-debt highlight; a small "today at the bar" summary.
     Only records sales — no stock. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Banknote, Coffee, NotebookPen, ShoppingBasket, Wallet } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { clientName, money, today } from "@/lib/domain/core"
import { balanceOf } from "@/lib/domain/tab"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import BarList from "@/components/charts/BarList.vue"
import PosMenu from "@/components/staff/pos/PosMenu.vue"
import PosCart from "@/components/staff/pos/PosCart.vue"
import PosOpenTabs from "@/components/staff/pos/PosOpenTabs.vue"
import PosTabSheet from "@/components/staff/pos/PosTabSheet.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const { t, L, eur } = useI18n()

const tab = ref("sale")
const lines = ref<{ itemId: string; qty: number }[]>([])
const cartClient = ref<string | null>(null)
const cartMode = ref<"quick" | "tab">("quick")
const sheetClient = ref<string | null>(null)
const cartEl = ref<HTMLElement | null>(null)

const inCart = computed(() => Object.fromEntries(lines.value.map((l) => [l.itemId, l.qty])))
const cartCount = computed(() => lines.value.reduce((s, l) => s + l.qty, 0))
const cartTotal = computed(() => money(lines.value.reduce((s, l) => s + (dbs.db.menu.find((m) => m.id === l.itemId)?.price ?? 0) * l.qty, 0)))

function add(itemId: string): void {
  const l = lines.value.find((x) => x.itemId === itemId)
  if (l) l.qty += 1
  else lines.value.push({ itemId, qty: 1 })
}

// From a client's tab: start a new order onto that tab.
function orderFor(clientId: string): void {
  cartMode.value = "tab"
  cartClient.value = clientId
  sheetClient.value = null
  tab.value = "sale"
}
function toCart(): void {
  cartEl.value?.scrollIntoView({ behavior: "smooth", block: "start" })
}

// Today at the bar (café lines of this base).
const summary = computed(() => {
  const db = dbs.db
  const entries = db.tab.filter((e) => e.source === "cafe" && e.baseId === session.baseId && e.date === today(db))
  const sold = money(entries.reduce((s, e) => s + e.amount, 0))
  const cash = money(entries.filter((e) => e.paymentId && db.payments.find((p) => p.id === e.paymentId)?.method === "cash").reduce((s, e) => s + e.amount, 0))
  const onTabs = money(entries.filter((e) => e.clientId && !e.paymentId).reduce((s, e) => s + e.amount, 0))
  const qty: Record<string, number> = {}
  let items = 0
  for (const e of entries) {
    const m = db.menu.find((x) => x.id === e.refId)
    if (!m) continue
    const n = m.price > 0 ? Math.round(e.amount / m.price) : 1
    qty[m.id] = (qty[m.id] ?? 0) + n
    items += n
  }
  const top = Object.entries(qty)
    .map(([id, n]) => ({ label: L(db.menu.find((m) => m.id === id)?.name), value: n }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6)
  const byCat = (["coffee", "soft", "food", "bar"] as const).map((c) => ({
    label: t(`pos.cat.${c}`),
    value: money(entries.filter((e) => db.menu.find((m) => m.id === e.refId)?.category === c).reduce((s, e) => s + e.amount, 0)),
  }))
  return { sold, cash, onTabs, items, top, byCat }
})

const openTabs = computed(() => {
  const ids = new Set(dbs.db.tab.filter((e) => e.clientId && !e.paymentId && e.baseId === session.baseId).map((e) => e.clientId!))
  let due = 0
  let n = 0
  for (const id of ids) {
    const b = balanceOf(dbs.db, id)
    if (b.due > 0) {
      due += b.due
      n += 1
    }
  }
  return { n, due: money(due) }
})

// The latest sales on this base's bar, for a quick visual check.
const recent = computed(() =>
  dbs.db.tab
    .filter((e) => e.source === "cafe" && e.baseId === session.baseId && e.date === today(dbs.db))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8),
)
</script>

<template>
  <div class="space-y-5 pb-20 xl:pb-0">
    <PageHeader :title="t('pos.title')" :description="t('pos.desc', { base: L(dbs.db.bases.find((b) => b.id === session.baseId)?.name) })" />

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard :label="t('pos.statSold')" :value="eur(summary.sold)" :icon="Coffee" :hint="t('pos.statItems', { n: summary.items })" />
      <StatCard :label="t('pos.statCash')" :value="eur(summary.cash)" :icon="Banknote" tone="success" />
      <StatCard :label="t('pos.statOnTabs')" :value="eur(summary.onTabs)" :icon="NotebookPen" tone="info" />
      <StatCard :label="t('pos.statOpen')" :value="eur(openTabs.due)" :icon="Wallet" :tone="openTabs.n ? 'warning' : 'default'" :hint="t('pos.openCount', { n: openTabs.n })" />
    </div>

    <Tabs v-model="tab" class="space-y-4">
      <TabsList class="grid h-11 w-full grid-cols-3 sm:inline-flex sm:w-auto">
        <TabsTrigger value="sale" class="h-9 px-4">{{ t("pos.tabSale") }}</TabsTrigger>
        <TabsTrigger value="tabs" class="h-9 px-4">{{ t("pos.tabTabs") }} · {{ openTabs.n }}</TabsTrigger>
        <TabsTrigger value="today" class="h-9 px-4">{{ t("pos.tabToday") }}</TabsTrigger>
      </TabsList>

      <TabsContent value="sale">
        <div class="grid gap-5 xl:grid-cols-[1fr_380px]">
          <PosMenu :in-cart="inCart" @add="add" />
          <div ref="cartEl" class="scroll-mt-20">
            <Card class="p-4 xl:sticky xl:top-20">
              <PosCart v-model:lines="lines" v-model:client-id="cartClient" v-model:mode="cartMode" :base-id="session.baseId" />
            </Card>
          </div>
        </div>
        <!-- phone: the cart is below the menu — a sticky bar jumps to it -->
        <button
          v-if="cartCount > 0"
          type="button"
          class="fixed inset-x-3 bottom-3 z-30 flex h-14 items-center justify-between rounded-xl bg-brand-indigo px-4 text-white shadow-lg xl:hidden"
          @click="toCart"
        >
          <span class="inline-flex items-center gap-2 text-sm font-semibold"><ShoppingBasket class="size-5" />{{ t("pos.items", { n: cartCount }) }}</span>
          <span class="text-lg font-bold tabular-nums">{{ eur(cartTotal) }} →</span>
        </button>
      </TabsContent>

      <TabsContent value="tabs">
        <div class="max-w-2xl">
          <PosOpenTabs :base-id="session.baseId" @open="sheetClient = $event" />
        </div>
      </TabsContent>

      <TabsContent value="today">
        <div class="grid gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader class="pb-2"><CardTitle class="text-base">{{ t("pos.topItems") }}</CardTitle></CardHeader>
            <CardContent>
              <BarList v-if="summary.top.length" :items="summary.top" />
              <p v-else class="py-6 text-center text-sm text-muted-foreground">{{ t("pos.noSales") }}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader class="pb-2"><CardTitle class="text-base">{{ t("pos.byCategory") }}</CardTitle></CardHeader>
            <CardContent><BarList :items="summary.byCat" :format="eur" /></CardContent>
          </Card>
          <Card>
            <CardHeader class="pb-2"><CardTitle class="flex items-center gap-1.5 text-base">{{ t("pos.recent") }} <InfoHint :text="t('pos.recordsOnly')" /></CardTitle></CardHeader>
            <CardContent>
              <p v-if="!recent.length" class="py-6 text-center text-sm text-muted-foreground">{{ t("pos.noSales") }}</p>
              <ul v-else class="divide-y">
                <li v-for="e in recent" :key="e.id" class="flex items-center gap-2 py-1.5 text-sm">
                  <span class="w-11 shrink-0 text-xs tabular-nums text-muted-foreground">{{ e.at.slice(11, 16) }}</span>
                  <span class="min-w-0 flex-1 truncate">{{ e.description }}<span class="text-xs text-muted-foreground"> · {{ e.clientId ? clientName(dbs.db, e.clientId) : t("pos.anonymous") }}</span></span>
                  <span class="tabular-nums">{{ eur(e.amount) }}</span>
                </li>
              </ul>
            </CardContent>
          </Card>
        </div>
      </TabsContent>
    </Tabs>

    <PosTabSheet v-model:client-id="sheetClient" :base-id="session.baseId" @order="orderFor" />
  </div>
</template>
