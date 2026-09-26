<!-- app/components/staff/booking/CancelBookingDialog.vue -->
<!-- Cancel one booking. More than 24h ahead → the paid amount becomes a credit (package hour goes
     back). Inside 24h only the manager may cancel, granting a discretionary credit. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { TriangleAlert } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { cancelBooking, paidFor } from "@/lib/domain/bookings"
import { clientName } from "@/lib/domain/core"
import { minutesUntil } from "@/lib/time"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ bookingId: string | null }>()
const emit = defineEmits<{ done: [] }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, eur, day } = useI18n()

const booking = computed(() => dbs.db.bookings.find((b) => b.id === props.bookingId))
const credit = ref("0")
watch(open, (o) => o && (credit.value = "0"))

const info = computed(() => {
  const b = booking.value
  if (!b) return null
  const s = b.sessionId ? dbs.db.sessions.find((x) => x.id === b.sessionId) : undefined
  const mins = minutesUntil(dbs.db.settings.demoNow, b.date, b.start)
  const late = mins < dbs.db.settings.cancelHours * 60 && !(s?.rebookUnlocked ?? false)
  return { late, paid: paidFor(dbs.db, b.id), pkg: !!b.packageId, hoursLeft: Math.round(mins / 6) / 10 }
})
const blocked = computed(() => !!info.value?.late && session.role !== "manager")
const discretionary = computed(() => !!info.value?.late && session.role === "manager" && !info.value.pkg)
const creditNum = computed(() => Number(String(credit.value).replace(",", ".")))
const creditValid = computed(() => !discretionary.value || (Number.isFinite(creditNum.value) && creditNum.value >= 0 && creditNum.value <= (info.value?.paid ?? 0)))

function submit(): void {
  const b = booking.value
  if (!b || blocked.value || !creditValid.value) return
  const opts = discretionary.value ? { credit: creditNum.value } : {}
  if (run((db, actor) => cancelBooking(db, actor, b.id, opts), "sc.cancelled")) {
    open.value = false
    emit("done")
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t("sc.cancel.title") }}</DialogTitle>
        <DialogDescription v-if="booking">{{ booking.code }} · {{ clientName(dbs.db, booking.clientId) }} · {{ day(booking.date) }} {{ booking.start }}</DialogDescription>
      </DialogHeader>
      <div v-if="info" class="space-y-3 text-sm">
        <div v-if="blocked" class="flex gap-2 rounded-md border border-destructive/30 bg-destructive/8 p-3 text-destructive">
          <TriangleAlert class="mt-0.5 size-4 shrink-0" />
          <p>{{ t("cancel.managerOnly") }}</p>
        </div>
        <template v-else>
          <p v-if="info.pkg" class="rounded-md bg-muted p-3">{{ t("sc.cancel.packageBack") }}</p>
          <p v-else-if="!info.late" class="rounded-md bg-muted p-3">
            {{ info.paid > 0 ? t("sc.cancel.fullCredit", { amount: eur(info.paid), until: dbs.db.settings.seasonEnd.split("-").reverse().join(".") }) : t("sc.cancel.nothingPaid") }}
          </p>
          <div v-else class="space-y-2">
            <p class="rounded-md border border-warning/40 bg-warning/10 p-3">{{ t("sc.cancel.lateManager", { hours: Math.max(0, info.hoursLeft) }) }}</p>
            <div class="space-y-1.5">
              <Label for="cx-credit">{{ t("sc.cancel.creditLabel", { max: eur(info.paid) }) }}</Label>
              <Input id="cx-credit" v-model="credit" inputmode="decimal" :disabled="info.paid <= 0" />
              <p v-if="!creditValid" class="text-xs text-destructive">{{ t("sc.cancel.creditInvalid", { max: eur(info.paid) }) }}</p>
            </div>
          </div>
          <p class="text-xs text-muted-foreground">{{ t("sc.cancel.clientNotified") }}</p>
        </template>
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t("common.close") }}</Button>
        <Button variant="destructive" :disabled="blocked || !creditValid" @click="submit">{{ t("sc.cancel.submit") }}</Button>
      </DialogFooter>
    </DialogScrollContent>
  </Dialog>
</template>
