<!-- app/components/staff/events/StaffEventCard.vue -->
<!-- One event in the staff list: key facts, fill level, boards needed, and the sign-ups with their
     paid status. Actions: edit, open/close sign-ups, add a participant, cancel the event. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CalendarDays, ChevronDown, Clock, MapPin, Pencil, UserPlus, Users, X } from "lucide-vue-next"
import type { SurfEvent } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { clientName, today } from "@/lib/domain/core"
import { fromMin, toMin } from "@/lib/time"
import { boardsNeeded, cancelEvent, cancelSignup, signUp, signupAmount, signupOpen, signupPaid, signupsOf, updateEvent } from "@/lib/domain/events"
import { cn } from "@/lib/utils"

const props = defineProps<{ event: SurfEvent }>()
const emit = defineEmits<{ edit: [SurfEvent] }>()

const dbs = useDb()
const run = useRun()
const { t, L, eur, day } = useI18n()

const expanded = ref(false)
const confirmCancel = ref(false)
const addOpen = ref(false)
const addClient = ref<string | null>(null)
const addOwnBoard = ref(false)
const removeId = ref<string | null>(null)

const signups = computed(() =>
  signupsOf(dbs.db, props.event.id)
    .map((s) => ({ s, name: clientName(dbs.db, s.clientId), paid: signupPaid(dbs.db, s), amount: signupAmount(props.event, s.bringOwnBoard) }))
    .sort((a, b) => a.name.localeCompare(b.name)),
)
const taken = computed(() => signups.value.length)
const fill = computed(() => Math.min(100, Math.round((taken.value / Math.max(1, props.event.capacity)) * 100)))
const boards = computed(() => boardsNeeded(dbs.db, props.event.id))
const paidSum = computed(() => signups.value.filter((x) => x.paid).reduce((s, x) => s + x.amount, 0))
const openSum = computed(() => signups.value.filter((x) => !x.paid).reduce((s, x) => s + x.amount, 0))
const past = computed(() => props.event.date < today(dbs.db))
const end = computed(() => fromMin(toMin(props.event.start) + props.event.durationMin))
const canAdd = computed(() => signupOpen(dbs.db, props.event, true) && taken.value < props.event.capacity)

const statusTone = computed(() => (props.event.status === "open" ? (past.value ? "slate" : "green") : props.event.status === "closed" ? "amber" : "red"))
const statusLabel = computed(() => (past.value && props.event.status !== "cancelled" ? t("events.status.past") : t(`events.status.${props.event.status}`)))

function toggleOpen(): void {
  const next = props.event.status === "open" ? "closed" : "open"
  run((db, actor) => updateEvent(db, actor, props.event.id, { status: next }), next === "open" ? "events.reopened" : "events.closedMsg")
}
function doCancel(): void {
  run((db, actor) => cancelEvent(db, actor, props.event.id), "events.cancelledMsg")
  confirmCancel.value = false
}
function add(): void {
  if (!addClient.value) return
  const id = addClient.value
  const res = run((db, actor) => signUp(db, actor, { eventId: props.event.id, clientId: id, bringOwnBoard: addOwnBoard.value, pay: "onsite" }), "events.participantAdded")
  if (res) {
    addOpen.value = false
    addClient.value = null
    addOwnBoard.value = false
    expanded.value = true
  }
}
function remove(): void {
  if (!removeId.value) return
  const id = removeId.value
  run((db, actor) => cancelSignup(db, actor, id), "events.participantRemoved")
  removeId.value = null
}
</script>

<template>
  <Card :class="cn('overflow-hidden p-0', event.status === 'cancelled' && 'opacity-70')">
    <div class="flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
      <div class="flex size-14 shrink-0 flex-col items-center justify-center rounded-lg bg-brand-indigo text-white">
        <span class="text-lg font-bold leading-none">{{ event.date.slice(8, 10) }}</span>
        <span class="text-[10px] uppercase tracking-wide text-brand-sun">{{ day(event.date, { month: "long" }).slice(0, 3) }}</span>
      </div>
      <div class="min-w-0 flex-1 space-y-2">
        <div class="flex flex-wrap items-center gap-2">
          <h3 class="text-base font-semibold">{{ L(event.title) }}</h3>
          <StatusPill :status="event.status" :label="statusLabel" :tone="statusTone" />
        </div>
        <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span class="inline-flex items-center gap-1"><CalendarDays class="size-3.5" />{{ day(event.date) }}</span>
          <span class="inline-flex items-center gap-1"><Clock class="size-3.5" />{{ event.start }}–{{ end }}</span>
          <span class="inline-flex items-center gap-1"><MapPin class="size-3.5" />{{ L(dbs.db.bases.find((b) => b.id === event.baseId)?.name) }}</span>
        </div>
        <p v-if="L(event.description)" class="line-clamp-2 text-sm text-muted-foreground">{{ L(event.description) }}</p>
        <div class="grid grid-cols-2 gap-2 pt-1 text-sm sm:grid-cols-4">
          <div>
            <p class="text-[11px] text-muted-foreground">{{ t("events.signedUp") }}</p>
            <p class="font-semibold tabular-nums">{{ taken }} / {{ event.capacity }}</p>
            <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div class="h-full rounded-full bg-primary" :style="{ width: fill + '%' }" />
            </div>
          </div>
          <div>
            <p class="text-[11px] text-muted-foreground">{{ t("events.boardsNeeded") }}</p>
            <p class="font-semibold tabular-nums">{{ boards }}</p>
          </div>
          <div>
            <p class="text-[11px] text-muted-foreground">{{ t("events.priceShort") }}</p>
            <p class="font-semibold tabular-nums">{{ eur(event.price) }} <span class="text-xs font-normal text-muted-foreground">+ {{ eur(event.boardRentalPrice) }} {{ t("events.board") }}</span></p>
          </div>
          <div>
            <p class="text-[11px] text-muted-foreground">{{ t("events.paidOpen") }}</p>
            <p class="font-semibold tabular-nums">{{ eur(paidSum) }} <span class="text-xs font-normal text-warning-foreground">/ {{ eur(openSum) }}</span></p>
          </div>
        </div>
      </div>
      <div v-if="event.status !== 'cancelled' && !past" class="flex flex-wrap gap-2 sm:flex-col sm:items-stretch">
        <Button size="sm" variant="outline" @click="emit('edit', event)"><Pencil class="size-3.5" />{{ t("common.edit") }}</Button>
        <Button size="sm" variant="outline" :disabled="!canAdd" @click="addOpen = true"><UserPlus class="size-3.5" />{{ t("events.addParticipant") }}</Button>
        <Button size="sm" variant="ghost" @click="toggleOpen">{{ event.status === "open" ? t("events.closeSignups") : t("events.openSignups") }}</Button>
        <Button size="sm" variant="ghost" class="text-destructive hover:text-destructive" @click="confirmCancel = true">{{ t("events.cancelEvent") }}</Button>
      </div>
    </div>

    <button
      type="button"
      class="flex w-full items-center justify-between border-t bg-muted/40 px-4 py-2 text-left text-xs font-medium text-muted-foreground hover:bg-muted"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      <span class="inline-flex items-center gap-1.5"><Users class="size-3.5" />{{ t("events.signupsList", { n: taken }) }}</span>
      <ChevronDown :class="cn('size-4 transition-transform', expanded && 'rotate-180')" />
    </button>
    <div v-if="expanded" class="border-t">
      <p v-if="signups.length === 0" class="px-4 py-6 text-center text-sm text-muted-foreground">{{ t("events.noSignups") }}</p>
      <ul v-else class="divide-y">
        <li v-for="x in signups" :key="x.s.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
          <span class="min-w-0 flex-1 truncate font-medium">{{ x.name }}</span>
          <span class="text-xs text-muted-foreground">{{ x.s.bringOwnBoard ? t("events.ownBoard") : t("events.rentBoard") }}</span>
          <span class="w-16 text-right tabular-nums">{{ eur(x.amount) }}</span>
          <StatusPill
            :status="x.paid ? 'online' : 'unpaid'"
            :label="x.paid ? (x.s.paid === 'online' ? t('paid.online') : t('events.paidOnsite')) : t('events.payOnsite')"
            :tone="x.paid ? 'green' : 'amber'"
          />
          <button
            v-if="event.status !== 'cancelled' && !past"
            type="button"
            class="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            :aria-label="t('events.removeParticipant')"
            @click="removeId = x.s.id"
          >
            <X class="size-3.5" />
          </button>
        </li>
      </ul>
    </div>

    <!-- add participant -->
    <Dialog v-model:open="addOpen">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t("events.addParticipant") }}</DialogTitle>
          <DialogDescription>{{ t("events.addParticipantHelp") }}</DialogDescription>
        </DialogHeader>
        <div class="space-y-4">
          <ClientPicker v-model="addClient" />
          <div class="flex items-center gap-2">
            <Checkbox id="own-board" v-model="addOwnBoard" />
            <Label for="own-board">{{ t("events.ownBoard") }}</Label>
          </div>
          <p class="text-sm">
            {{ t("common.total") }}: <span class="font-semibold">{{ eur(signupAmount(event, addOwnBoard)) }}</span>
            <span class="text-muted-foreground"> · {{ t("events.toTab") }}</span>
          </p>
        </div>
        <DialogFooter class="gap-2">
          <Button variant="outline" @click="addOpen = false">{{ t("common.cancel") }}</Button>
          <Button :disabled="!addClient" @click="add">{{ t("common.add") }}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog :open="confirmCancel" @update:open="confirmCancel = $event">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("events.cancelConfirmTitle") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("events.cancelConfirmText", { n: taken }) }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.back") }}</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="doCancel">{{ t("events.cancelEvent") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <AlertDialog :open="!!removeId" @update:open="(v: boolean) => { if (!v) removeId = null }">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("events.removeParticipant") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("events.removeConfirmText") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.back") }}</AlertDialogCancel>
          <AlertDialogAction @click="remove">{{ t("common.confirm") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Card>
</template>
