<!-- app/components/staff/pos/PosCart.vue -->
<!-- The order being rung up: quantities, then either an anonymous quick sale paid in cash now, or
     the client's tab (found by name / phone; old debt shows a warning but does not block). -->
<script setup lang="ts">
import { computed } from "vue"
import { Banknote, Minus, NotebookPen, Plus, ShoppingBasket, TriangleAlert, Trash2, UserRound, Zap } from "lucide-vue-next"
import type { BaseId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { money } from "@/lib/domain/core"
import { balanceOf, sell } from "@/lib/domain/tab"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

interface CartLine {
  itemId: string
  qty: number
}

const lines = defineModel<CartLine[]>("lines", { required: true })
const clientId = defineModel<string | null>("clientId", { default: null })
const mode = defineModel<"quick" | "tab">("mode", { default: "quick" })
const props = defineProps<{ baseId: BaseId }>()
const dbs = useDb()
const run = useRun()
const { t, L, eur } = useI18n()

const rows = computed(() =>
  lines.value
    .map((l) => ({ ...l, item: dbs.db.menu.find((m) => m.id === l.itemId) }))
    .filter((r): r is typeof r & { item: NonNullable<typeof r.item> } => !!r.item),
)
const total = computed(() => money(rows.value.reduce((s, r) => s + r.item.price * r.qty, 0)))
const count = computed(() => rows.value.reduce((s, r) => s + r.qty, 0))
const bal = computed(() => (clientId.value ? balanceOf(dbs.db, clientId.value) : null))

function change(itemId: string, d: number): void {
  const l = lines.value.find((x) => x.itemId === itemId)
  if (!l) return
  l.qty += d
  if (l.qty <= 0) lines.value = lines.value.filter((x) => x.itemId !== itemId)
}

const canSell = computed(() => count.value > 0 && (mode.value === "quick" || !!clientId.value))

function checkout(payNowCash: boolean): void {
  if (!canSell.value) return
  const cid = mode.value === "tab" ? clientId.value : null
  const res = run(
    (db, actor) => sell(db, actor, { clientId: cid, baseId: props.baseId, lines: lines.value.map((l) => ({ ...l })), payNowCash: cid ? payNowCash : true }),
    cid ? (payNowCash ? "pos.soldPaid" : "pos.soldTab") : "pos.soldCash",
  )
  if (res) {
    lines.value = []
    if (!cid) clientId.value = null
  }
}
const seg = (on: boolean) => cn("flex h-11 flex-1 items-center justify-center gap-1.5 rounded-md text-sm font-semibold transition-colors", on ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground")
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="flex items-center justify-between">
      <h2 class="flex items-center gap-2 font-semibold"><ShoppingBasket class="size-4 text-primary" />{{ t("pos.cart") }}</h2>
      <button v-if="rows.length" type="button" class="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-muted-foreground hover:text-destructive" @click="lines = []">
        <Trash2 class="size-3.5" />{{ t("pos.clear") }}
      </button>
    </div>

    <p v-if="!rows.length" class="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">{{ t("pos.cartEmpty") }}</p>
    <ul v-else class="divide-y rounded-lg border">
      <li v-for="r in rows" :key="r.itemId" class="flex items-center gap-2 px-3 py-2">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{{ L(r.item.name) }}</p>
          <p class="text-xs text-muted-foreground tabular-nums">{{ eur(r.item.price) }} × {{ r.qty }} = <b class="text-foreground">{{ eur(money(r.item.price * r.qty)) }}</b></p>
        </div>
        <button type="button" class="flex size-10 items-center justify-center rounded-md border hover:bg-accent" :aria-label="t('pos.less')" @click="change(r.itemId, -1)"><Minus class="size-4" /></button>
        <span class="w-6 text-center font-bold tabular-nums">{{ r.qty }}</span>
        <button type="button" class="flex size-10 items-center justify-center rounded-md border hover:bg-accent" :aria-label="t('pos.more')" @click="change(r.itemId, 1)"><Plus class="size-4" /></button>
      </li>
    </ul>

    <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
      <button type="button" :class="seg(mode === 'quick')" @click="mode = 'quick'"><Zap class="size-4" />{{ t("pos.modeQuick") }}</button>
      <button type="button" :class="seg(mode === 'tab')" @click="mode = 'tab'"><UserRound class="size-4" />{{ t("pos.modeTab") }}</button>
    </div>

    <div v-if="mode === 'tab'" class="space-y-2">
      <ClientPicker v-model="clientId" :placeholder="t('pos.findClient')" />
      <div v-if="bal && bal.oldDue > 0" class="flex gap-2 rounded-md border border-warning/50 bg-warning/10 p-2.5 text-xs text-warning-foreground">
        <TriangleAlert class="size-4 shrink-0 text-warning" />
        <span>{{ t("pos.oldDebtWarn", { old: eur(bal.oldDue), due: eur(bal.due) }) }}</span>
      </div>
      <p v-else-if="bal && bal.due > 0" class="text-xs text-muted-foreground">{{ t("pos.currentDue", { due: eur(bal.due) }) }}</p>
    </div>

    <div class="flex items-center justify-between rounded-lg bg-brand-indigo px-4 py-3 text-white">
      <span class="text-sm">{{ t("common.total") }} · {{ t("pos.items", { n: count }) }}</span>
      <span class="text-2xl font-bold tabular-nums">{{ eur(total) }}</span>
    </div>

    <Button v-if="mode === 'quick'" class="h-14 text-base" :disabled="!canSell" @click="checkout(true)">
      <Banknote class="size-5" />{{ t("pos.payCash", { amount: eur(total) }) }}
    </Button>
    <div v-else class="grid grid-cols-2 gap-2">
      <Button class="h-14 text-base" :disabled="!canSell" @click="checkout(false)"><NotebookPen class="size-5" />{{ t("pos.toTab") }}</Button>
      <Button variant="outline" class="h-14 text-base" :disabled="!canSell" @click="checkout(true)"><Banknote class="size-5" />{{ t("pos.paidNow") }}</Button>
    </div>
  </div>
</template>
