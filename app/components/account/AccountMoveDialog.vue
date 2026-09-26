<!-- app/components/account/AccountMoveDialog.vue -->
<!-- Move a lesson to another free slot (findSlots, excluding the booking itself) → moveBooking. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import type { Booking } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { findSlots } from "@/lib/domain/availability"
import { moveBooking } from "@/lib/domain/bookings"
import { bookableDates } from "@/lib/domain/booking-flow"

const props = defineProps<{ booking: Booking | null }>()
const open = defineModel<boolean>("open", { default: false })

const dbs = useDb()
const run = useRun()
const { t, L, day } = useI18n()

const date = ref<string | null>(null)
const start = ref<string | null>(null)
const b = computed(() => props.booking)
const session = computed(() => (b.value?.sessionId ? dbs.db.sessions.find((s) => s.id === b.value!.sessionId) : undefined))
const sport = computed(() => dbs.db.sports.find((s) => s.id === b.value?.sportId))
const instructor = computed(() => dbs.db.instructors.find((i) => i.id === session.value?.instructorId))
const dates = computed(() => bookableDates(dbs.db))
const slots = computed(() => {
  if (!b.value || !date.value) return []
  return findSlots(dbs.db, {
    baseId: b.value.baseId,
    sportId: b.value.sportId,
    level: b.value.level,
    type: session.value?.type ?? "individual",
    seats: b.value.seats,
    date: date.value,
    // A chosen (paid) instructor moves with the lesson.
    instructorId: b.value.instructorChosen ? (session.value?.instructorId ?? null) : null,
    excludeBookingId: b.value.id,
  }).map((s) => (b.value && date.value === b.value.date && s.start === b.value.start ? { ...s, available: false, reason: "acct.currentSlot" } : s))
})

watch(open, (o) => {
  if (o && b.value) {
    date.value = dates.value.includes(b.value.date) ? b.value.date : (dates.value[0] ?? null)
    start.value = null
  }
})
watch(slots, (list) => {
  if (start.value && !list.some((s) => s.start === start.value && s.available)) start.value = null
})

function confirm(): void {
  if (!b.value || !date.value || !start.value) return
  const id = b.value.id
  const to = { date: date.value, start: start.value }
  const res = run((db, actor) => moveBooking(db, actor, id, to), "acct.movedToast")
  if (res) open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-xl">
      <DialogHeader>
        <DialogTitle>{{ t("acct.moveTitle") }}</DialogTitle>
        <DialogDescription v-if="b">
          {{ L(sport?.name) }} · {{ day(b.date) }} {{ b.start }} · {{ b.code }}
        </DialogDescription>
      </DialogHeader>
      <div v-if="b && sport" class="min-w-0 space-y-4">
        <p v-if="b.instructorChosen && instructor" class="rounded-lg bg-muted px-3 py-2 text-xs text-muted-foreground">{{ t("acct.moveKeepsInstructor", { name: instructor.name }) }}</p>
        <SiteDateStrip v-model="date" :dates="dates" />
        <SiteSlotGrid v-model="start" :slots="slots" :duration-min="sport.durationMin" :group="session?.type === 'group'" />
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button :disabled="!start" @click="confirm">{{ t("acct.moveConfirm") }}</Button>
      </DialogFooter>
    </DialogScrollContent>
  </Dialog>
</template>
