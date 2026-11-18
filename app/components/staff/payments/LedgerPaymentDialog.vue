<!-- app/components/staff/payments/LedgerPaymentDialog.vue -->
<!-- Quick payment dialog for reception / manager. kind="partial": pay part of the client's due (the
     line that is only partly covered is split). kind="advance": money on account before services.
     Without a clientId prop the client is picked with ClientPicker. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { HandCoins, PiggyBank } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { balanceOf } from "@/lib/domain/tab"
import { choiceToMethod, payAdvance, payPartial, type PayChoice } from "@/lib/domain/ledger"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import ClientPicker from "@/components/shared/ClientPicker.vue"
import PayMethodPicker from "./PayMethodPicker.vue"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ kind: "partial" | "advance"; clientId?: string | null }>()
const emit = defineEmits<{ paid: [] }>()

const dbs = useDb()
const me = useSession()
const run = useRun()
const { t, eur } = useI18n()

const picked = ref<string | null>(null)
const amount = ref("")
const choice = ref<PayChoice>("cash")
watch(open, (o) => {
  if (!o) return
  picked.value = props.clientId ?? null
  amount.value = ""
  choice.value = "cash"
})

const clientId = computed(() => props.clientId ?? picked.value)
const due = computed(() => (clientId.value ? balanceOf(dbs.db, clientId.value).due : 0))
const value = computed(() => Number(amount.value.replace(",", ".")))
const valid = computed(() => {
  if (!clientId.value || !(value.value > 0) || !Number.isFinite(value.value)) return false
  if (Math.abs(value.value * 100 - Math.round(value.value * 100)) > 1e-6) return false // whole cents
  return props.kind === "advance" || value.value <= due.value
})
const afterAdvance = computed(() => Math.round(((value.value || 0) - due.value) * 100) / 100)
const left = computed(() => Math.max(0, Math.round((due.value - (value.value || 0)) * 100) / 100))

function quick(f: number): void {
  amount.value = String(Math.round(due.value * f * 100) / 100)
}

function submit(): void {
  if (!valid.value || !clientId.value) return
  const id = clientId.value
  const amt = value.value
  const { method, channel } = choiceToMethod(choice.value)
  const base = me.baseId
  const ok =
    props.kind === "partial"
      ? run((db, actor) => payPartial(db, actor, id, amt, method, base, channel), "pay.partialDone")
      : run((db, actor) => payAdvance(db, actor, id, amt, method, base, channel), "pay.advanceDone")
  if (ok) {
    open.value = false
    emit("paid")
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-md">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2">
          <component :is="kind === 'partial' ? HandCoins : PiggyBank" class="size-4.5 text-primary" />{{ t(`pay.${kind}.title`) }}
        </DialogTitle>
        <DialogDescription>{{ t(`pay.${kind}.hint`) }}</DialogDescription>
      </DialogHeader>
      <form class="grid gap-3.5" @submit.prevent="submit">
        <div v-if="!props.clientId" class="space-y-1.5">
          <Label>{{ t("common.client") }}</Label>
          <ClientPicker v-model="picked" />
        </div>
        <div v-if="clientId" class="flex items-center justify-between rounded-md bg-muted/60 px-3 py-2 text-sm">
          <span class="text-muted-foreground">{{ due < 0 ? t("pay.onAccount") : t("sc.tab.dueLabel") }}</span>
          <span :class="['font-semibold tabular-nums', due > 0 ? 'text-destructive' : due < 0 ? 'text-success' : '']">{{ eur(Math.abs(due)) }}</span>
        </div>
        <p v-if="kind === 'partial' && clientId && due <= 0" class="text-sm text-muted-foreground">{{ t("tab.nothingDue") }}</p>
        <div class="space-y-1.5">
          <Label for="lp-amount">{{ t("common.amount") }} (€)</Label>
          <Input id="lp-amount" v-model="amount" inputmode="decimal" :disabled="!clientId || (kind === 'partial' && due <= 0)" />
          <div v-if="kind === 'partial' && due > 0" class="flex flex-wrap gap-1">
            <Button v-for="f in [0.25, 0.5, 0.75]" :key="f" type="button" size="xs" variant="outline" @click="quick(f)">{{ f * 100 }}%</Button>
          </div>
          <p v-if="kind === 'partial' && amount && !valid && clientId && due > 0" class="text-xs text-destructive">{{ t("ledger.amountInvalid", { max: eur(due) }) }}</p>
        </div>
        <div class="space-y-1.5">
          <Label>{{ t("pay.method") }}</Label>
          <PayMethodPicker v-model="choice" />
        </div>
        <p v-if="valid && kind === 'partial'" class="text-sm">{{ t("pay.partial.after", { amount: eur(left) }) }}</p>
        <p v-if="valid && kind === 'advance'" class="text-sm">
          {{ afterAdvance >= 0 ? t("pay.advance.after", { amount: eur(afterAdvance) }) : t("pay.partial.after", { amount: eur(-afterAdvance) }) }}
        </p>
        <DialogFooter class="gap-2">
          <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!valid">{{ t(`pay.${kind}.submit`) }}</Button>
        </DialogFooter>
      </form>
    </DialogScrollContent>
  </Dialog>
</template>
