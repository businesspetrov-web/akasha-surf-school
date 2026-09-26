<!-- app/components/staff/booking/BookingActions.vue -->
<!-- The per-booking action buttons (confirm chosen instructor, no-show, move, cancel), filtered by
     role: instructors act only on their own lessons, only reception/manager confirm and cancel. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { ArrowRightLeft, BadgeCheck, CircleSlash, Waves, XCircle } from "lucide-vue-next"
import type { Booking } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { confirmInstructor, markNoShow } from "@/lib/domain/bookings"
import { canWorkSession, seesMoney } from "@/lib/domain/schedule"
import { minutesUntil } from "@/lib/time"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import MoveBookingDialog from "./MoveBookingDialog.vue"
import CancelBookingDialog from "./CancelBookingDialog.vue"

const props = withDefaults(defineProps<{ booking: Booking; size?: "xs" | "sm" }>(), { size: "sm" })
const emit = defineEmits<{ changed: [] }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t } = useI18n()

const sess = computed(() => (props.booking.sessionId ? dbs.db.sessions.find((s) => s.id === props.booking.sessionId) : undefined))
const active = computed(() => props.booking.status === "booked")
const isLesson = computed(() => props.booking.kind === "lesson")
const canWork = computed(() => canWorkSession(session.role, session.instructorId, sess.value))
const money = computed(() => seesMoney(session.role))
const started = computed(() => minutesUntil(dbs.db.settings.demoNow, props.booking.date, props.booking.start) <= 0)
const needsConfirm = computed(() => active.value && props.booking.instructorChosen && !props.booking.instructorConfirmed)

const moveOpen = ref(false)
const cancelOpen = ref(false)
const noShowOpen = ref(false)

function confirm(): void {
  if (run((db, actor) => confirmInstructor(db, actor, props.booking.id), "sc.confirmed")) emit("changed")
}
function noShow(): void {
  if (run((db, actor) => markNoShow(db, actor, props.booking.id), "sc.noShowDone")) emit("changed")
}
</script>

<template>
  <div v-if="active" class="flex flex-wrap gap-1.5">
    <Button v-if="needsConfirm && money" :size="size" @click="confirm"><BadgeCheck />{{ t("sc.act.confirmInstructor") }}</Button>
    <template v-if="isLesson && canWork">
      <Button :size="size" variant="outline" @click="moveOpen = true"><ArrowRightLeft />{{ t("sc.act.move") }}</Button>
      <Button v-if="started" :size="size" variant="outline" @click="noShowOpen = true"><CircleSlash />{{ t("sc.act.noShow") }}</Button>
    </template>
    <Button v-if="!isLesson && money" :size="size" variant="outline" as-child>
      <NuxtLink to="/staff/rentals"><Waves />{{ t("sc.act.openRentals") }}</NuxtLink>
    </Button>
    <Button v-if="money" :size="size" variant="ghost" class="text-destructive hover:bg-destructive/10 hover:text-destructive" @click="cancelOpen = true"><XCircle />{{ t("sc.act.cancel") }}</Button>

    <MoveBookingDialog v-model:open="moveOpen" :booking-id="booking.id" @done="emit('changed')" />
    <CancelBookingDialog v-model:open="cancelOpen" :booking-id="booking.id" @done="emit('changed')" />
    <AlertDialog v-model:open="noShowOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("sc.noShow.title") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("sc.noShow.text", { code: booking.code }) }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="noShow">{{ t("sc.act.noShow") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
