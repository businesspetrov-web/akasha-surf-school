<!-- app/components/staff/cash/RefundDialog.vue -->
<!-- Manager only: marks a payment as refunded. The money itself is returned manually outside the
     system; the payment then leaves the takings. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import type { Payment } from "@/types/domain"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { markRefund } from "@/lib/domain/cash"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ payment: Payment | null; who: string }>()
const run = useRun()
const { t, eur, stampShort } = useI18n()
const note = ref("")
watch(open, (v) => v && (note.value = ""))
const valid = computed(() => !!props.payment && note.value.trim().length > 0)

function save(): void {
  if (!valid.value || !props.payment) return
  const id = props.payment.id
  if (run((db, actor) => markRefund(db, actor, id, note.value), "cash.refundMarked")) open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent v-if="payment" class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t("cash.refundTitle") }}</DialogTitle>
        <DialogDescription>{{ t("cash.refundHelp") }}</DialogDescription>
      </DialogHeader>
      <div class="space-y-4">
        <div class="rounded-lg bg-muted p-3 text-sm">
          <p class="font-medium">{{ who }}</p>
          <p class="text-muted-foreground">{{ stampShort(payment.at) }} · {{ t(`method.${payment.method}`) }} · <span class="font-semibold text-foreground">{{ eur(payment.amount) }}</span></p>
        </div>
        <div class="space-y-1.5">
          <Label for="rf-note">{{ t("cash.refundNote") }} *</Label>
          <Textarea id="rf-note" v-model="note" rows="2" maxlength="300" :placeholder="t('cash.refundNotePlaceholder')" />
        </div>
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button :disabled="!valid" @click="save">{{ t("cash.refundMark") }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
