<!-- app/components/staff/pos/PosTabSheet.vue -->
<!-- One client's running tab: every line (lessons, rentals, café, co-working, umbrellas), paid and
     due; "Pay cash" settles the whole remaining balance at once; manual discount. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Banknote, BadgePercent, History, Plus } from "lucide-vue-next"
import type { BaseId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { clientOf, money, today } from "@/lib/domain/core"
import { balanceOf, discountTab, payBalance } from "@/lib/domain/tab"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

const clientId = defineModel<string | null>("clientId", { default: null })
const props = defineProps<{ baseId: BaseId }>()
const emit = defineEmits<{ order: [clientId: string] }>()
const dbs = useDb()
const run = useRun()
const { t, eur, stampShort } = useI18n()

const open = computed({ get: () => !!clientId.value, set: (v) => !v && (clientId.value = null) })
const client = computed(() => clientOf(dbs.db, clientId.value))
const bal = computed(() => (clientId.value ? balanceOf(dbs.db, clientId.value) : null))
const unpaid = computed(() => [...(bal.value?.unpaid ?? [])].sort((a, b) => b.at.localeCompare(a.at)))
const paid = computed(() => (bal.value?.entries ?? []).filter((e) => e.paymentId).sort((a, b) => b.at.localeCompare(a.at)))
const showPaid = ref(false)

const payOpen = ref(false)
const discOpen = ref(false)
const discKind = ref<"percent" | "amount">("percent")
const discValue = ref<number | undefined>(undefined)
const discNote = ref("")
watch(clientId, () => {
  showPaid.value = false
  discOpen.value = false
  discValue.value = undefined
  discNote.value = ""
})
const discPreview = computed(() => {
  const due = bal.value?.due ?? 0
  const v = Number(discValue.value ?? 0)
  if (!(v > 0)) return 0
  return money(discKind.value === "percent" ? (due * Math.min(v, 100)) / 100 : Math.min(v, due))
})
const discValid = computed(() => discPreview.value > 0 && (discKind.value === "amount" || Number(discValue.value) <= 100))

function pay(): void {
  const id = clientId.value
  payOpen.value = false
  if (id) run((db, actor) => payBalance(db, actor, id, "cash", props.baseId), "pos.paidDone")
}
function applyDiscount(): void {
  const id = clientId.value
  if (!id || !discValid.value) return
  const res = run((db, actor) => discountTab(db, actor, id, props.baseId, discKind.value, Number(discValue.value), discNote.value.trim()), "pos.discountDone")
  if (res) {
    discOpen.value = false
    discValue.value = undefined
    discNote.value = ""
  }
}
function baseShort(id: string): string {
  return dbs.db.bases.find((b) => b.id === id)?.name.bg.split(" ")[0] ?? id
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent side="right" class="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md">
      <SheetHeader class="border-b p-5 pr-12 text-left">
        <SheetTitle>{{ client ? `${client.firstName} ${client.lastName}` : "—" }}</SheetTitle>
        <SheetDescription>{{ client?.phone || "—" }} · {{ client?.email || "—" }}</SheetDescription>
      </SheetHeader>

      <div v-if="bal" class="flex-1 space-y-4 p-5">
        <div class="grid grid-cols-3 gap-2 text-center">
          <div class="rounded-lg bg-muted p-2">
            <p class="text-[11px] text-muted-foreground">{{ t("common.total") }}</p>
            <p class="font-bold tabular-nums">{{ eur(bal.total) }}</p>
          </div>
          <div class="rounded-lg bg-success/10 p-2">
            <p class="text-[11px] text-muted-foreground">{{ t("pos.paid") }}</p>
            <p class="font-bold tabular-nums text-success">{{ eur(bal.paid) }}</p>
          </div>
          <div :class="cn('rounded-lg p-2', bal.due > 0 ? 'bg-destructive/10' : 'bg-muted')">
            <p class="text-[11px] text-muted-foreground">{{ t("pos.due") }}</p>
            <p :class="cn('font-bold tabular-nums', bal.due > 0 && 'text-destructive')">{{ eur(bal.due) }}</p>
          </div>
        </div>
        <p v-if="bal.oldDue > 0" class="flex items-center gap-2 rounded-md border border-warning/50 bg-warning/10 p-2.5 text-xs text-warning-foreground">
          <History class="size-4 shrink-0 text-warning" />{{ t("pos.oldDebtLine", { amount: eur(bal.oldDue) }) }}
        </p>

        <section>
          <h3 class="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t("pos.unpaidLines") }}</h3>
          <p v-if="!unpaid.length" class="rounded-md border border-dashed py-4 text-center text-sm text-muted-foreground">{{ t("tab.nothingDue") }}</p>
          <ul v-else class="divide-y rounded-lg border">
            <li v-for="e in unpaid" :key="e.id" :class="cn('flex items-start gap-2 px-3 py-2', e.date < today(dbs.db) && 'bg-warning/5')">
              <div class="min-w-0 flex-1">
                <p class="text-sm leading-snug">{{ e.description }}</p>
                <p class="text-[11px] text-muted-foreground">
                  {{ stampShort(e.at) }} · {{ t(`source.${e.source}`) }} · {{ baseShort(e.baseId) }}
                  <span v-if="e.date < today(dbs.db)" class="font-semibold text-warning-foreground"> · {{ t("pos.rolledOver") }}</span>
                </p>
              </div>
              <span :class="cn('text-sm font-semibold tabular-nums', e.amount < 0 && 'text-success')">{{ eur(e.amount) }}</span>
            </li>
          </ul>
        </section>

        <div v-if="discOpen" class="space-y-2 rounded-lg border p-3">
          <div class="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
            <button v-for="k in ['percent', 'amount'] as const" :key="k" type="button" :class="cn('h-9 rounded text-sm font-medium', discKind === k ? 'bg-background shadow' : 'text-muted-foreground')" @click="discKind = k">
              {{ k === "percent" ? "%" : "€" }}
            </button>
          </div>
          <Input v-model.number="discValue" type="number" min="0" :max="discKind === 'percent' ? 100 : undefined" inputmode="decimal" class="h-10" :placeholder="t('pos.discountValue')" />
          <Input v-model="discNote" maxlength="60" class="h-10" :placeholder="t('pos.discountNote')" />
          <div class="flex items-center justify-between gap-2">
            <span class="text-sm text-muted-foreground">−{{ eur(discPreview) }}</span>
            <div class="flex gap-2">
              <Button variant="ghost" class="h-10" @click="discOpen = false">{{ t("common.cancel") }}</Button>
              <Button class="h-10" :disabled="!discValid" @click="applyDiscount">{{ t("pos.applyDiscount") }}</Button>
            </div>
          </div>
        </div>

        <section v-if="paid.length">
          <button type="button" class="text-xs font-semibold uppercase tracking-wide text-muted-foreground hover:text-foreground" @click="showPaid = !showPaid">
            {{ t("pos.paidLines", { n: paid.length }) }} {{ showPaid ? "▴" : "▾" }}
          </button>
          <ul v-if="showPaid" class="mt-2 divide-y rounded-lg border opacity-80">
            <li v-for="e in paid" :key="e.id" class="flex items-start gap-2 px-3 py-1.5">
              <div class="min-w-0 flex-1">
                <p class="text-xs leading-snug">{{ e.description }}</p>
                <p class="text-[11px] text-muted-foreground">{{ stampShort(e.at) }} · {{ t(`source.${e.source}`) }}</p>
              </div>
              <span class="text-xs tabular-nums">{{ eur(e.amount) }}</span>
            </li>
          </ul>
        </section>
      </div>

      <div v-if="bal && clientId" class="sticky bottom-0 space-y-2 border-t bg-background p-4">
        <Button class="h-14 w-full text-base" :disabled="bal.due <= 0" @click="payOpen = true">
          <Banknote class="size-5" />{{ t("pos.payAllCash", { amount: eur(bal.due) }) }}
        </Button>
        <div class="grid grid-cols-2 gap-2">
          <Button variant="outline" class="h-11" :disabled="bal.due <= 0" @click="discOpen = !discOpen"><BadgePercent class="size-4" />{{ t("pos.discount") }}</Button>
          <Button variant="outline" class="h-11" @click="emit('order', clientId!)"><Plus class="size-4" />{{ t("pos.addOrder") }}</Button>
        </div>
      </div>
    </SheetContent>
  </Sheet>

  <AlertDialog v-model:open="payOpen">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t("pos.payConfirmTitle", { amount: eur(bal?.due ?? 0) }) }}</AlertDialogTitle>
        <AlertDialogDescription>{{ t("pos.payConfirmDesc") }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
        <AlertDialogAction @click="pay">{{ t("pos.payConfirm") }}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
