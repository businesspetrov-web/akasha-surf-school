<!-- app/components/staff/rentals/RentalDamageDialog.vue -->
<!-- Damage without insurance is charged on site by hand: an "other" line on the client's tab.
     Reception / manager only. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import type { Booking } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { canHandleMoney, clientName, fail, ok } from "@/lib/domain/core"
import { addTabEntry } from "@/lib/domain/tab"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ booking: Booking | null }>()
const dbs = useDb()
const run = useRun()
const { t, eur } = useI18n()

const amount = ref<number | undefined>(undefined)
const note = ref("")
watch(open, (v) => {
  if (v) {
    amount.value = undefined
    note.value = ""
  }
})
const valid = computed(() => !!props.booking && amount.value !== undefined && amount.value > 0 && amount.value <= 5000)

function submit(): void {
  const b = props.booking
  if (!b || !valid.value) return
  const value = Number(amount.value)
  const text = note.value.trim()
  const res = run((db, actor) => {
    if (!canHandleMoney(actor)) return fail("common.forbidden")
    if (!(value > 0)) return fail("rent.damageAmount")
    return ok(addTabEntry(db, { clientId: b.clientId, baseId: b.baseId, source: "other", description: `Щета · ${b.code}${text ? ` · ${text}` : ""}`, amount: value, refId: b.id }))
  }, "rent.damageCharged")
  if (res) open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t("rent.damage") }}</DialogTitle>
        <DialogDescription v-if="booking">
          {{ clientName(dbs.db, booking.clientId) }} · {{ booking.code }}
          <span v-if="booking.insurance" class="mt-1 block font-medium text-primary">{{ t("rent.damageInsured") }}</span>
          <span v-else class="mt-1 block">{{ t("rent.damageHint") }}</span>
        </DialogDescription>
      </DialogHeader>
      <div class="space-y-3">
        <div class="space-y-1.5">
          <Label for="dmg-amount">{{ t("common.amount") }} (€)</Label>
          <Input id="dmg-amount" v-model.number="amount" type="number" min="1" step="1" inputmode="decimal" class="h-10" />
        </div>
        <div class="space-y-1.5">
          <Label for="dmg-note">{{ t("rent.damageNote") }}</Label>
          <Input id="dmg-note" v-model="note" maxlength="80" class="h-10" :placeholder="t('rent.damageNotePh')" />
        </div>
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" class="h-10" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button class="h-10" :disabled="!valid" @click="submit">{{ t("rent.damageSubmit", { amount: eur(amount ?? 0) }) }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
