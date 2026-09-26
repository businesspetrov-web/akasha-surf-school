<!-- app/components/account/AccountUpcoming.vue -->
<!-- The client's (and his children's) upcoming lessons and rentals: move / cancel himself up to 24h
     before (then only via the team), weather unlock, instructor awaiting confirmation. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { AlertTriangle, CalendarClock, CalendarPlus, CloudRain, MapPin, Phone, UserRound, Users, XCircle } from "lucide-vue-next"
import type { Booking } from "@/types/domain"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { cancelBooking, paidFor } from "@/lib/domain/bookings"
import { selfChange, upcomingBookings } from "@/lib/domain/booking-flow"
import { fromMin, toMin } from "@/lib/time"

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, eur, day, dateShort } = useI18n()

const list = computed(() => (session.client ? upcomingBookings(dbs.db, session.client.id) : []))
const moving = ref<Booking | null>(null)
const moveOpen = ref(false)
const cancelling = ref<Booking | null>(null)
const cancelOpen = ref(false)

function sportOf(b: Booking) {
  return dbs.db.sports.find((s) => s.id === b.sportId)
}
function sessionOf(b: Booking) {
  return b.sessionId ? dbs.db.sessions.find((s) => s.id === b.sessionId) : undefined
}
function instructorOf(b: Booking): string | null {
  const s = sessionOf(b)
  return s ? (dbs.db.instructors.find((i) => i.id === s.instructorId)?.name ?? null) : null
}
function endOf(b: Booking): string {
  return b.durationMin !== null ? fromMin(toMin(b.start) + b.durationMin) : "…"
}
function countdown(b: Booking): string {
  const m = selfChange(dbs.db, b).minutesLeft
  if (m <= 0) return t("acct.now")
  if (m < 60) return t("acct.inMin", { n: m })
  if (m < 48 * 60) return t("acct.inHours", { n: Math.floor(m / 60) })
  return t("acct.inDays", { n: Math.floor(m / 1440) })
}
function cancelOutcome(b: Booking): string {
  if (b.packageId) return t("acct.cancelPackage")
  const paid = paidFor(dbs.db, b.id)
  return paid > 0 ? t("acct.cancelCredit", { amount: eur(paid), until: dateShort(dbs.db.settings.seasonEnd) }) : t("acct.cancelNoCharge")
}

function askMove(b: Booking): void {
  moving.value = b
  moveOpen.value = true
}
function askCancel(b: Booking): void {
  cancelling.value = b
  cancelOpen.value = true
}
function doCancel(): void {
  const b = cancelling.value
  if (!b) return
  run((db, actor) => cancelBooking(db, actor, b.id), "acct.cancelledToast")
  cancelOpen.value = false
}
</script>

<template>
  <div class="space-y-4">
    <p class="flex items-start gap-2 rounded-xl border border-brand-teal/30 bg-brand-teal/5 px-3 py-2.5 text-sm">
      <CalendarClock class="mt-0.5 size-4 shrink-0 text-brand-teal" />
      <span>{{ t("acct.policy", { hours: dbs.db.settings.cancelHours, until: dateShort(dbs.db.settings.seasonEnd) }) }}</span>
    </p>

    <EmptyState v-if="list.length === 0" :icon="CalendarPlus" :title="t('acct.noUpcoming')" :description="t('acct.noUpcomingText')">
      <Button as-child class="mt-2"><NuxtLink to="/book">{{ t("site.navBook") }}</NuxtLink></Button>
    </EmptyState>

    <article v-for="b in list" :key="b.id" class="overflow-hidden rounded-2xl border bg-card">
      <div class="flex items-start gap-3 p-4">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-teal/15 text-brand-teal">
          <AppIcon :name="sportOf(b)?.icon ?? 'Waves'" class="size-5" />
        </span>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p class="font-bold">
              {{ b.kind === "rental" ? t("wiz.rentalOf", { sport: L(sportOf(b)?.name) }) : L(sportOf(b)?.name) }}
            </p>
            <span class="text-xs text-muted-foreground">
              {{ b.kind === "lesson" ? `${t(`level.${b.level}`)} · ${t(`type.${sessionOf(b)?.type ?? "individual"}`)}` : `× ${b.seats}` }}
            </span>
          </div>
          <p class="mt-0.5 text-sm font-medium">{{ day(b.date) }} · {{ b.start }}–{{ endOf(b) }} <span class="text-xs font-normal text-muted-foreground">({{ countdown(b) }})</span></p>
          <div class="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span class="inline-flex items-center gap-1"><MapPin class="size-3.5" />{{ L(dbs.db.bases.find((x) => x.id === b.baseId)?.name) }}</span>
            <span v-if="instructorOf(b)" class="inline-flex items-center gap-1"><UserRound class="size-3.5" />{{ instructorOf(b) }}</span>
            <span v-if="b.participants.length > 1 || b.participants[0]?.clientId !== session.client?.id" class="inline-flex items-center gap-1">
              <Users class="size-3.5" />{{ b.participants.map((p) => p.name).join(", ") }}
            </span>
            <span class="font-mono">{{ b.code }}</span>
          </div>
          <div class="mt-2 flex flex-wrap gap-1.5">
            <StatusPill :status="b.paidBy" />
            <StatusPill v-if="b.instructorChosen && !b.instructorConfirmed" status="pending" tone="amber" :label="t('acct.instructorPending')" />
            <StatusPill v-if="b.insurance" status="ins" tone="teal" :label="t('acct.insured')" />
          </div>
        </div>
      </div>

      <p v-if="selfChange(dbs.db, b).unlocked" class="flex items-start gap-2 border-t bg-info/10 px-4 py-2.5 text-sm text-info">
        <CloudRain class="mt-0.5 size-4 shrink-0" />{{ t("acct.weatherUnlocked") }}
      </p>

      <div class="flex flex-wrap items-center gap-2 border-t bg-muted/30 px-4 py-3">
        <template v-if="selfChange(dbs.db, b).allowed">
          <Button v-if="b.kind === 'lesson'" size="sm" variant="outline" class="h-9" @click="askMove(b)">
            <CalendarClock class="size-4" />{{ t("acct.move") }}
          </Button>
          <Button size="sm" variant="ghost" class="h-9 text-destructive hover:text-destructive" @click="askCancel(b)">
            <XCircle class="size-4" />{{ t("acct.cancel") }}
          </Button>
        </template>
        <p v-else class="flex items-start gap-2 text-xs text-muted-foreground">
          <AlertTriangle class="mt-0.5 size-3.5 shrink-0 text-warning" />
          <span>{{ t("acct.lateOnlyTeam", { hours: dbs.db.settings.cancelHours }) }} <a href="tel:+359888000000" class="inline-flex items-center gap-1 font-semibold text-primary"><Phone class="size-3" />+359 888 000 000</a></span>
        </p>
      </div>
    </article>

    <AccountMoveDialog v-model:open="moveOpen" :booking="moving" />

    <AlertDialog v-model:open="cancelOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("acct.cancelTitle") }}</AlertDialogTitle>
          <AlertDialogDescription v-if="cancelling">
            {{ L(sportOf(cancelling)?.name) }} · {{ day(cancelling.date) }} {{ cancelling.start }} · {{ cancelling.code }}.
            {{ cancelOutcome(cancelling) }}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("acct.keep") }}</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="doCancel">{{ t("acct.cancelConfirm") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
