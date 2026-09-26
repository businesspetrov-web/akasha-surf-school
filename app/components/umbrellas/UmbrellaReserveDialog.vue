<!-- app/components/umbrellas/UmbrellaReserveDialog.vue -->
<!-- Reception: reserve a spot for a phone call (no prepayment, held until 1h after arrival), or seat
     a walk-in right now and charge the day price (cash or onto the tab). -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import type { UmbrellaSpot } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { baseOf, clientName, clientOf, nowHm, today } from "@/lib/domain/core"
import { reserveSpot, seatWalkIn } from "@/lib/domain/umbrellas"
import { fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ spot: UmbrellaSpot | null; date: string; walkIn: boolean }>()
const dbs = useDb()
const run = useRun()
const { t, eur, day } = useI18n()

const who = ref<"client" | "name">("client")
const clientId = ref<string | null>(null)
const name = ref("")
const phone = ref("")
const arriveBy = ref("10:00")
const pay = ref<"cash" | "tab">("cash")

function defaultArrive(): string {
  const base = props.spot ? baseOf(dbs.db, props.spot.baseId) : null
  const open = base ? toMin(base.open) : 540
  if (props.date !== today(dbs.db)) return "10:00"
  const now = toMin(nowHm(dbs.db))
  return fromMin(Math.max(open, Math.ceil(now / 30) * 30))
}
watch(open, (v) => {
  if (!v) return
  who.value = "client"
  clientId.value = null
  name.value = ""
  phone.value = ""
  arriveBy.value = defaultArrive()
  pay.value = "cash"
})
watch(clientId, (id) => {
  const c = clientOf(dbs.db, id)
  if (c) phone.value = c.phone
})

const finalName = computed(() => (who.value === "client" && clientId.value ? clientName(dbs.db, clientId.value) : name.value.trim()))
const valid = computed(() => {
  if (!props.spot) return false
  if (who.value === "client" && !clientId.value) return false
  if (finalName.value.length < 2) return false
  if (!props.walkIn && (!/^\+?[\d\s()-]{6,}$/.test(phone.value.trim()) || !/^\d{2}:\d{2}$/.test(arriveBy.value))) return false
  if (props.walkIn && pay.value === "tab" && !clientId.value) return false
  return true
})

function submit(): void {
  const spot = props.spot
  if (!spot || !valid.value) return
  const cid = who.value === "client" ? clientId.value : null
  const res = props.walkIn
    ? run((db, actor) => seatWalkIn(db, actor, { spotId: spot.id, clientId: cid, name: finalName.value, phone: phone.value, pay: pay.value }), "umb.walkInDone")
    : run((db, actor) => reserveSpot(db, actor, { spotId: spot.id, date: props.date, clientId: cid, name: finalName.value, phone: phone.value, arriveBy: arriveBy.value, source: "phone" }), "umb.reserved")
  if (res) open.value = false
}
const seg = (on: boolean) => cn("h-10 flex-1 rounded-md border text-sm font-medium transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92vh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ walkIn ? t("umb.walkInTitle") : t("umb.reserveTitle") }} · №{{ spot?.number }}</DialogTitle>
        <DialogDescription>
          {{ spot ? t(spot.kind === "set" ? "umb.setDesc" : "umb.shadeDesc") : "" }} · {{ eur(spot?.price ?? 0) }} · {{ day(date) }}
        </DialogDescription>
      </DialogHeader>

      <div class="space-y-4">
        <div class="flex gap-2">
          <button type="button" :class="seg(who === 'client')" @click="who = 'client'">{{ t("umb.withProfile") }}</button>
          <button type="button" :class="seg(who === 'name')" @click="who = 'name'">{{ t("umb.withoutProfile") }}</button>
        </div>
        <ClientPicker v-if="who === 'client'" v-model="clientId" />
        <div v-else class="space-y-1.5">
          <Label for="umb-name">{{ t("common.name") }}</Label>
          <Input id="umb-name" v-model="name" class="h-10" maxlength="60" />
        </div>
        <div class="space-y-1.5">
          <Label for="umb-phone">{{ t("common.phone") }} <span v-if="walkIn" class="font-normal text-muted-foreground">({{ t("common.optional") }})</span></Label>
          <Input id="umb-phone" v-model="phone" type="tel" class="h-10" placeholder="+359 …" />
        </div>
        <div v-if="!walkIn" class="space-y-1.5">
          <Label for="umb-arrive">{{ t("umb.arriveBy") }}</Label>
          <Input id="umb-arrive" v-model="arriveBy" type="time" step="900" class="h-10" />
          <p class="text-xs text-muted-foreground">{{ t("umb.holdHint", { min: dbs.db.settings.umbrellaHoldMinutes }) }}</p>
        </div>
        <div v-else class="space-y-1.5">
          <Label>{{ t("rent.payment") }}</Label>
          <div class="flex gap-2">
            <button type="button" :class="seg(pay === 'cash')" @click="pay = 'cash'">{{ t("umb.payCash") }}</button>
            <button type="button" :class="seg(pay === 'tab')" :disabled="!clientId" @click="pay = 'tab'">{{ t("umb.payTab") }}</button>
          </div>
        </div>
      </div>

      <DialogFooter class="gap-2">
        <Button variant="outline" class="h-10" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button class="h-10" :disabled="!valid" @click="submit">{{ walkIn ? t("umb.walkInSubmit", { amount: eur(spot?.price ?? 0) }) : t("umb.reserveSubmit") }}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
