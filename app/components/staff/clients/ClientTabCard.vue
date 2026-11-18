<!-- app/components/staff/clients/ClientTabCard.vue -->
<!-- The client's single running tab (lessons, rentals, café, co-working…): every line, paid / due,
     pay the whole rest in cash at the bar, pay part of it, take an advance (money on account), give a
     manual discount, and — for a parent or child — switch to the family view. Reception / manager only. -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue"
import { Banknote, HandCoins, Percent, PiggyBank, Receipt, TriangleAlert, Users } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { balanceOf, discountTab, payBalance } from "@/lib/domain/tab"
import { hasFamily } from "@/lib/domain/ledger"
import { cn } from "@/lib/utils"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import FamilyBalanceView from "@/components/staff/payments/FamilyBalanceView.vue"
import LedgerPaymentDialog from "@/components/staff/payments/LedgerPaymentDialog.vue"

const props = defineProps<{ clientId: string }>()
const dbs = useDb()
const me = useSession()
const run = useRun()
const { t, eur, stampShort } = useI18n()

const bal = computed(() => balanceOf(dbs.db, props.clientId))
const showAll = ref(false)
const entries = computed(() => {
  const list = [...bal.value.entries].reverse()
  return showAll.value ? list : list.filter((e) => !e.paymentId).concat(list.filter((e) => e.paymentId).slice(0, 8))
})
const hiddenCount = computed(() => bal.value.entries.length - entries.value.length)

const payOpen = ref(false)
function pay(): void {
  run((db, actor) => payBalance(db, actor, props.clientId, "cash", me.baseId), "sc.tab.paid")
}

const discOpen = ref(false)
const disc = reactive({ kind: "percent" as "percent" | "amount", value: "", note: "" })
watch(discOpen, (o) => o && Object.assign(disc, { kind: "percent", value: "", note: "" }))
const discValue = computed(() => Number(disc.value.replace(",", ".")))
const discValid = computed(() => discValue.value > 0 && (disc.kind === "amount" || discValue.value <= 100))
const discPreview = computed(() => (!discValid.value ? 0 : disc.kind === "percent" ? (bal.value.due * discValue.value) / 100 : Math.min(discValue.value, bal.value.due)))
function applyDiscount(): void {
  if (!discValid.value) return
  if (run((db, actor) => discountTab(db, actor, props.clientId, me.baseId, disc.kind, discValue.value, disc.note.trim()), "sc.tab.discounted")) discOpen.value = false
}
const SOURCE_TONE: Record<string, string> = { lesson: "bg-primary/12 text-primary", rental: "bg-info/12 text-info", cafe: "bg-warning/20 text-warning-foreground", advance: "bg-success/12 text-success", other: "bg-muted text-muted-foreground" }

// partial payment / advance (money on account) / family view
const ledgerOpen = ref(false)
const ledgerKind = ref<"partial" | "advance">("partial")
function openLedger(k: "partial" | "advance"): void {
  ledgerKind.value = k
  ledgerOpen.value = true
}
const family = computed(() => hasFamily(dbs.db, props.clientId))
const familyView = ref(false)
</script>

<template>
  <Card class="gap-0 py-0">
    <CardHeader class="flex flex-row flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
      <CardTitle class="flex items-center gap-2 text-base"><Receipt class="size-4 text-muted-foreground" />{{ t("sc.tab.title") }}</CardTitle>
      <div class="flex flex-wrap gap-1.5">
        <label v-if="family" class="mr-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
          <input v-model="familyView" type="checkbox" class="size-3.5 accent-[var(--primary)]" /><Users class="size-3.5" />{{ t("pay.family.toggle") }}
        </label>
        <Button size="sm" variant="outline" @click="openLedger('advance')"><PiggyBank />{{ t("pay.advance.short") }}</Button>
        <Button size="sm" variant="outline" :disabled="bal.due <= 0" @click="openLedger('partial')"><HandCoins />{{ t("pay.partial.short") }}</Button>
        <Button size="sm" variant="outline" :disabled="bal.due <= 0" @click="discOpen = true"><Percent />{{ t("sc.tab.discount") }}</Button>
        <Button size="sm" :disabled="bal.due <= 0" @click="payOpen = true"><Banknote />{{ t("sc.tab.payCash") }}</Button>
      </div>
    </CardHeader>
    <CardContent v-if="family && familyView" class="p-0">
      <FamilyBalanceView :client-id="clientId" />
    </CardContent>
    <CardContent v-else class="p-0">
      <div class="grid grid-cols-3 divide-x border-b text-center">
        <div class="px-2 py-2.5">
          <p class="text-[11px] uppercase tracking-wide text-muted-foreground">{{ t("common.total") }}</p>
          <p class="font-semibold tabular-nums">{{ eur(bal.total) }}</p>
        </div>
        <div class="px-2 py-2.5">
          <p class="text-[11px] uppercase tracking-wide text-muted-foreground">{{ t("sc.tab.paidLabel") }}</p>
          <p class="font-semibold tabular-nums text-success">{{ eur(bal.paid) }}</p>
        </div>
        <div class="px-2 py-2.5">
          <p class="text-[11px] uppercase tracking-wide text-muted-foreground">{{ t("sc.tab.dueLabel") }}</p>
          <p :class="cn('font-bold tabular-nums', bal.due > 0 ? 'text-destructive' : 'text-muted-foreground')">{{ eur(Math.max(0, bal.due)) }}</p>
        </div>
      </div>
      <p v-if="bal.due < 0" class="flex items-center gap-1.5 border-b bg-success/8 px-4 py-2 text-xs font-medium text-success">
        <PiggyBank class="size-3.5" />{{ t("pay.onAccountLine", { amount: eur(-bal.due) }) }}
      </p>
      <p v-if="bal.oldDue > 0" class="flex items-center gap-1.5 border-b bg-destructive/6 px-4 py-2 text-xs font-medium text-destructive">
        <TriangleAlert class="size-3.5" />{{ t("picker.oldDebt", { amount: eur(bal.oldDue) }) }}
      </p>
      <ul v-if="entries.length" class="max-h-80 divide-y overflow-y-auto text-sm">
        <li v-for="e in entries" :key="e.id" class="flex items-center gap-2 px-4 py-1.5">
          <span :class="cn('shrink-0 rounded px-1.5 text-[10px] font-medium', SOURCE_TONE[e.source] ?? 'bg-muted text-muted-foreground')">{{ t(`source.${e.source}`) }}</span>
          <span class="min-w-0 flex-1">
            <span class="block truncate">{{ e.description }}</span>
            <span class="block text-[11px] text-muted-foreground">{{ stampShort(e.at) }}</span>
          </span>
          <span :class="cn('shrink-0 tabular-nums', e.amount < 0 && 'text-success')">{{ eur(e.amount) }}</span>
          <span :class="cn('w-16 shrink-0 text-right text-[11px] font-medium', e.paymentId ? 'text-success' : 'text-warning-foreground')">{{ e.paymentId ? t("sc.tab.paidLine") : t("sc.tab.dueLine") }}</span>
        </li>
      </ul>
      <p v-else class="px-4 py-6 text-center text-sm text-muted-foreground">{{ t("sc.tab.empty") }}</p>
      <div v-if="hiddenCount > 0" class="border-t p-1.5 text-center">
        <Button size="xs" variant="ghost" @click="showAll = true">{{ t("sc.showMore", { n: hiddenCount }) }}</Button>
      </div>
    </CardContent>

    <LedgerPaymentDialog v-model:open="ledgerOpen" :kind="ledgerKind" :client-id="clientId" />

    <AlertDialog v-model:open="payOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("sc.tab.payTitle", { amount: eur(bal.due) }) }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("sc.tab.payText") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="pay">{{ t("sc.tab.payCash") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <Dialog v-model:open="discOpen">
      <DialogScrollContent class="max-w-sm">
        <DialogHeader>
          <DialogTitle>{{ t("sc.tab.discountTitle") }}</DialogTitle>
          <DialogDescription>{{ t("sc.tab.discountHint", { due: eur(bal.due) }) }}</DialogDescription>
        </DialogHeader>
        <form class="grid gap-3" @submit.prevent="applyDiscount">
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="k in ['percent', 'amount'] as const"
              :key="k"
              type="button"
              :class="cn('rounded-md border px-2 py-1.5 text-sm', disc.kind === k ? 'border-primary bg-primary/8 font-semibold text-primary' : 'hover:bg-accent')"
              @click="disc.kind = k"
            >
              {{ t(`sc.discount.${k}`) }}
            </button>
          </div>
          <div class="space-y-1.5">
            <Label for="td-val">{{ disc.kind === "percent" ? "%" : "€" }}</Label>
            <Input id="td-val" v-model="disc.value" inputmode="decimal" />
          </div>
          <div class="space-y-1.5">
            <Label for="td-note">{{ t("sc.discount.note") }} <span class="text-muted-foreground">({{ t("common.optional") }})</span></Label>
            <Input id="td-note" v-model="disc.note" />
          </div>
          <p v-if="discValid" class="text-sm">{{ t("sc.tab.discountPreview", { amount: eur(discPreview) }) }}</p>
          <DialogFooter class="gap-2">
            <Button type="button" variant="outline" @click="discOpen = false">{{ t("common.cancel") }}</Button>
            <Button type="submit" :disabled="!discValid">{{ t("sc.tab.discount") }}</Button>
          </DialogFooter>
        </form>
      </DialogScrollContent>
    </Dialog>
  </Card>
</template>
