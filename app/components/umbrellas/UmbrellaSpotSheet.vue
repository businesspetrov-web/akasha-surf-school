<!-- app/components/umbrellas/UmbrellaSpotSheet.vue -->
<!-- Reception's panel for one spot on one day: who reserved it, until when it is held, and the
     actions — arrived, extend the hold, charge (tab / cash), cancel; or reserve / seat a walk-in. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Banknote, CalendarPlus, Clock, NotebookPen, Phone, TimerReset, UserCheck, UserPlus, X } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { today } from "@/lib/domain/core"
import { activeReservation, cancelReservation, chargeUmbrella, extendHold, holdUntil, markArrived, spotOf, spotState } from "@/lib/domain/umbrellas"
import { fromMin, toMin } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

const spotId = defineModel<string | null>("spotId", { default: null })
const props = defineProps<{ date: string }>()
const emit = defineEmits<{ reserve: [spotId: string, walkIn: boolean] }>()
const dbs = useDb()
const run = useRun()
const { t, eur, day } = useI18n()

const open = computed({ get: () => !!spotId.value, set: (v) => !v && (spotId.value = null) })
const spot = computed(() => (spotId.value ? spotOf(dbs.db, spotId.value) : undefined))
const r = computed(() => (spotId.value ? activeReservation(dbs.db, spotId.value, props.date) : undefined))
const state = computed(() => (spotId.value ? spotState(dbs.db, spotId.value, props.date) : "free"))
const isToday = computed(() => props.date === today(dbs.db))
const hold = computed(() => (r.value ? holdUntil(dbs.db, r.value) : null))
const tabEntry = computed(() => (r.value ? dbs.db.tab.find((e) => e.refId === r.value!.id && e.source === "umbrella") : undefined))
const cancelOpen = ref(false)

const TONE: Record<string, "blue" | "amber" | "violet" | "green" | "slate"> = { free: "slate", reserved: "blue", late: "amber", occupied: "violet", paid: "green" }

function act(fn: Parameters<typeof run>[0], ok: string): void {
  run(fn, ok)
}
function extend(mins: number): void {
  const res = r.value
  if (!res || !hold.value) return
  const until = fromMin(toMin(hold.value) + mins)
  act((db, actor) => extendHold(db, actor, res.id, until), "umb.extended")
}
function doCancel(): void {
  const id = r.value?.id
  cancelOpen.value = false
  if (id) act((db, actor) => cancelReservation(db, actor, id), "umb.cancelled")
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent side="right" class="w-full overflow-y-auto sm:max-w-md">
      <SheetHeader class="pr-8 text-left">
        <SheetTitle>{{ spot ? `${t(spot.kind === "set" ? "umb.set" : "umb.shade")} №${spot.number}` : "" }}</SheetTitle>
        <SheetDescription>{{ spot ? t(spot.kind === "set" ? "umb.setDesc" : "umb.shadeDesc") : "" }} · {{ eur(spot?.price ?? 0) }} {{ t("common.perDay") }} · {{ day(date) }}</SheetDescription>
      </SheetHeader>

      <div v-if="spot" class="mt-5 space-y-4">
        <StatusPill :status="state" :label="t(`umb.state.${state}`)" :tone="TONE[state]" />

        <template v-if="r">
          <div class="space-y-2 rounded-lg border p-4">
            <p class="text-lg font-semibold">{{ r.name }}</p>
            <a v-if="r.phone" :href="`tel:${r.phone.replace(/\s/g, '')}`" class="flex items-center gap-2 text-sm text-primary"><Phone class="size-4" />{{ r.phone }}</a>
            <p class="flex items-center gap-2 text-sm"><Clock class="size-4 text-muted-foreground" />{{ t("umb.arrivesAt", { time: r.arriveBy }) }}</p>
            <p v-if="r.status === 'reserved'" class="flex items-center gap-2 text-sm">
              <TimerReset class="size-4 text-muted-foreground" />{{ t("umb.heldUntil", { time: hold ?? "" }) }}
              <span v-if="r.extendedUntil" class="rounded bg-primary/12 px-1.5 text-xs text-primary">{{ t("umb.extendedTag") }}</span>
            </p>
            <p class="text-xs text-muted-foreground">{{ t(`umb.source.${r.source}`) }}<template v-if="r.clientId"> · {{ t("umb.hasProfile") }}</template></p>
            <p v-if="r.paid" class="text-sm font-medium text-success">
              {{ tabEntry?.paymentId ? t("umb.paidCash", { amount: eur(tabEntry.amount) }) : t("umb.onTab", { amount: eur(tabEntry?.amount ?? spot.price) }) }}
            </p>
          </div>

          <div class="space-y-2">
            <Button v-if="r.status === 'reserved' && isToday" class="h-12 w-full text-base" @click="act((db, a) => markArrived(db, a, r!.id), 'umb.arrivedDone')">
              <UserCheck class="size-5" />{{ t("umb.arrived") }}
            </Button>
            <div v-if="r.status === 'reserved' && isToday" class="grid grid-cols-2 gap-2">
              <Button variant="outline" class="h-11" @click="extend(30)"><TimerReset class="size-4" />+30 {{ t("common.minutes") }}</Button>
              <Button variant="outline" class="h-11" @click="extend(60)"><TimerReset class="size-4" />+1 {{ t("common.hours") }}</Button>
            </div>
            <div v-if="!r.paid && isToday" class="grid grid-cols-2 gap-2">
              <Button variant="secondary" class="h-11" :disabled="!r.clientId" :title="!r.clientId ? t('umb.tabNeedsClient') : ''" @click="act((db, a) => chargeUmbrella(db, a, r!.id, 'tab'), 'umb.chargedTab')">
                <NotebookPen class="size-4" />{{ t("umb.payTab") }}
              </Button>
              <Button variant="secondary" class="h-11" @click="act((db, a) => chargeUmbrella(db, a, r!.id, 'cash'), 'umb.chargedCash')">
                <Banknote class="size-4" />{{ t("umb.payCash") }} {{ eur(spot.price) }}
              </Button>
            </div>
            <Button v-if="!r.paid" variant="ghost" class="h-10 w-full text-destructive hover:text-destructive" @click="cancelOpen = true">
              <X class="size-4" />{{ t("umb.cancel") }}
            </Button>
          </div>
        </template>

        <template v-else>
          <p class="text-sm text-muted-foreground">{{ t("umb.freeHint") }}</p>
          <div class="space-y-2">
            <Button v-if="isToday" class="h-12 w-full text-base" @click="emit('reserve', spot.id, true)"><UserPlus class="size-5" />{{ t("umb.walkIn") }}</Button>
            <Button :variant="isToday ? 'outline' : 'default'" class="h-11 w-full" @click="emit('reserve', spot.id, false)"><CalendarPlus class="size-4" />{{ t("umb.reserveTitle") }}</Button>
          </div>
        </template>
      </div>
    </SheetContent>
  </Sheet>

  <AlertDialog v-model:open="cancelOpen">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ t("umb.cancelTitle") }}</AlertDialogTitle>
        <AlertDialogDescription>{{ t("umb.cancelDesc") }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ t("common.back") }}</AlertDialogCancel>
        <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="doCancel">{{ t("umb.cancel") }}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
