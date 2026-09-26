<!-- app/components/staff/coworking/CoworkCheckInDialog.vue -->
<!-- Co-working check-in: a client, a day pass (charged now, onto the tab or in cash) or a package
     (already bought — nothing is charged). No fixed seat, only the seat count is limited. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Banknote, CalendarDays, NotebookPen, Package } from "lucide-vue-next"
import type { BaseId, CoworkVisit } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { clientName, today } from "@/lib/domain/core"
import { checkInCowork, coworkSeatsLeft } from "@/lib/domain/cowork"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ baseId: BaseId }>()
const dbs = useDb()
const run = useRun()
const { t, eur } = useI18n()

const clientId = ref<string | null>(null)
const pass = ref<CoworkVisit["pass"]>("day")
const payNow = ref(false)
watch(open, (v) => {
  if (!v) return
  clientId.value = null
  pass.value = "day"
  payNow.value = false
})

const already = computed(() => (clientId.value ? dbs.db.cowork.find((v) => v.clientId === clientId.value && v.date === today(dbs.db)) : undefined))
const seatsLeft = computed(() => coworkSeatsLeft(dbs.db, props.baseId))
const valid = computed(() => !!clientId.value && !already.value && seatsLeft.value > 0)

function submit(): void {
  if (!valid.value || !clientId.value) return
  const res = run((db, actor) => checkInCowork(db, actor, { clientId: clientId.value!, baseId: props.baseId, pass: pass.value, payNowCash: pass.value === "day" && payNow.value }), "cw.checkedIn")
  if (res) open.value = false
}
const seg = (on: boolean) => cn("flex flex-1 flex-col items-center justify-center gap-1 rounded-lg border p-3 text-center text-sm transition-colors", on ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary" : "bg-background hover:bg-accent")
const seg2 = (on: boolean) => cn("flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md border text-sm font-medium transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92vh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t("cw.checkInTitle") }}</DialogTitle>
        <DialogDescription>{{ t("cw.checkInDesc", { left: seatsLeft, seats: dbs.db.settings.coworkSeats }) }}</DialogDescription>
      </DialogHeader>
      <div class="space-y-4">
        <div class="space-y-1.5">
          <Label>{{ t("common.client") }}</Label>
          <ClientPicker v-model="clientId" :include-children="false" />
          <p v-if="already" class="text-xs font-medium text-warning-foreground">{{ t("cw.alreadyToday", { name: clientName(dbs.db, clientId) }) }}</p>
        </div>
        <div class="space-y-1.5">
          <Label class="flex items-center gap-1.5">{{ t("cw.pass") }} <InfoHint :text="t('cw.packAssumption')" /></Label>
          <div class="flex gap-2">
            <button type="button" :class="seg(pass === 'day')" @click="pass = 'day'">
              <CalendarDays class="size-5 text-primary" /><span class="font-semibold">{{ t("cw.pass.day") }}</span><span class="text-xs text-muted-foreground">{{ eur(dbs.db.settings.coworkDayPrice) }}</span>
            </button>
            <button type="button" :class="seg(pass === 'pack')" @click="pass = 'pack'">
              <Package class="size-5 text-primary" /><span class="font-semibold">{{ t("cw.pass.pack") }}</span><span class="text-xs text-muted-foreground">{{ t("cw.prepaid") }}</span>
            </button>
          </div>
        </div>
        <div v-if="pass === 'day'" class="space-y-1.5">
          <Label>{{ t("rent.payment") }}</Label>
          <div class="flex gap-2">
            <button type="button" :class="seg2(!payNow)" @click="payNow = false"><NotebookPen class="size-4" />{{ t("rent.payTab") }}</button>
            <button type="button" :class="seg2(payNow)" @click="payNow = true"><Banknote class="size-4" />{{ t("rent.payCash") }}</button>
          </div>
        </div>
        <p class="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">{{ t("cw.coffeeRule") }}</p>
        <p v-if="seatsLeft <= 0" class="text-sm font-medium text-destructive">{{ t("cw.full", { seats: dbs.db.settings.coworkSeats }) }}</p>
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" class="h-10" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button class="h-10" :disabled="!valid" @click="submit">{{ t("cw.checkIn") }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
