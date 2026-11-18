<!-- app/components/staff/rentals/DepositSettleDialog.vue -->
<!-- Settle a held rental deposit — separate from returning the gear: hand it back (refund), or keep
     all or part of it with a reason (e.g. damage). A kept deposit becomes revenue. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { HandCoins, ShieldAlert } from "lucide-vue-next"
import type { Deposit } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { clientName } from "@/lib/domain/core"
import { refundDeposit, retainDeposit } from "@/lib/domain/deposits"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ deposit: Deposit | null; afterReturn?: boolean }>()
const dbs = useDb()
const run = useRun()
const { t, eur } = useI18n()

const mode = ref<"refund" | "retain">("refund")
const amount = ref<number | string>(0)
const note = ref("")
watch(open, (v) => {
  if (v && props.deposit) {
    mode.value = "refund"
    amount.value = props.deposit.amount
    note.value = ""
  }
})
const code = computed(() => dbs.db.bookings.find((b) => b.id === props.deposit?.bookingId)?.code ?? "")
const kept = computed(() => Number(amount.value))
const valid = computed(() => {
  const d = props.deposit
  if (!d || d.status !== "held") return false
  if (mode.value === "refund") return true
  return note.value.trim().length > 0 && Number.isFinite(kept.value) && kept.value > 0 && kept.value <= d.amount
})

function submit(): void {
  const d = props.deposit
  if (!d || !valid.value) return
  const text = note.value.trim()
  const value = kept.value
  const res =
    mode.value === "refund"
      ? run((db, actor) => refundDeposit(db, actor, d.id), "dep.refunded")
      : run((db, actor) => retainDeposit(db, actor, d.id, text, value), "dep.retained")
  if (res) open.value = false
}
const seg = (on: boolean) => cn("flex h-auto flex-1 flex-col items-start gap-0.5 rounded-md border p-3 text-left text-sm transition-colors", on ? "border-primary bg-primary/10" : "hover:bg-accent")
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ afterReturn ? t("dep.afterReturnTitle") : t("dep.settleTitle") }}</DialogTitle>
        <DialogDescription v-if="deposit">
          {{ clientName(dbs.db, deposit.clientId) }} · {{ code }} · {{ t("dep.heldAmount", { amount: eur(deposit.amount), method: t(`dep.method.${deposit.method}`) }) }}
        </DialogDescription>
      </DialogHeader>
      <form class="space-y-4" @submit.prevent="submit">
        <div class="flex gap-2">
          <button type="button" :class="seg(mode === 'refund')" @click="mode = 'refund'">
            <span class="flex items-center gap-1.5 font-medium"><HandCoins class="size-4 text-success" />{{ t("dep.refund") }}</span>
            <span class="text-xs text-muted-foreground">{{ t("dep.refundHint") }}</span>
          </button>
          <button type="button" :class="seg(mode === 'retain')" @click="mode = 'retain'">
            <span class="flex items-center gap-1.5 font-medium"><ShieldAlert class="size-4 text-destructive" />{{ t("dep.retain") }}</span>
            <span class="text-xs text-muted-foreground">{{ t("dep.retainHint") }}</span>
          </button>
        </div>
        <template v-if="mode === 'retain' && deposit">
          <div class="space-y-1.5">
            <Label for="dep-kept">{{ t("dep.keptAmount") }} (€)</Label>
            <Input id="dep-kept" v-model="amount" type="number" min="0.01" :max="deposit.amount" step="0.01" inputmode="decimal" />
            <p v-if="kept > 0 && kept < deposit.amount" class="text-xs text-muted-foreground">{{ t("dep.restBack", { amount: eur(deposit.amount - kept) }) }}</p>
          </div>
          <div class="space-y-1.5">
            <Label for="dep-note">{{ t("dep.reason") }} *</Label>
            <Input id="dep-note" v-model="note" maxlength="160" :placeholder="t('dep.reasonPlaceholder')" />
          </div>
        </template>
        <DialogFooter class="gap-2">
          <Button type="button" variant="outline" @click="open = false">{{ afterReturn ? t("dep.later") : t("common.cancel") }}</Button>
          <Button type="submit" :variant="mode === 'retain' ? 'destructive' : 'default'" :disabled="!valid">
            {{ mode === "refund" ? t("dep.refundConfirm", { amount: eur(deposit?.amount ?? 0) }) : t("dep.retainConfirm", { amount: eur(kept || 0) }) }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
