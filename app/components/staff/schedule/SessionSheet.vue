<!-- app/components/staff/schedule/SessionSheet.vue -->
<!-- Side sheet of one session on the day board: details, whole-session actions (complete, transfer,
     weather) and every booking in it with its participants (level, last staff note) and actions. -->
<script setup lang="ts">
import { computed } from "vue"
import { BadgeAlert, CloudRain, NotebookPen, UserPlus, Users } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { clientName } from "@/lib/domain/core"
import { sessionCapacity } from "@/lib/domain/availability"
import { SPORT_COLOR, canWorkSession, seesMoney, seesPaidOf, sessionBookings } from "@/lib/domain/schedule"
import { fromMin, toMin } from "@/lib/time"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import StatusPill from "@/components/shared/StatusPill.vue"
import AppIcon from "@/components/shared/AppIcon.vue"
import BookingActions from "@/components/staff/booking/BookingActions.vue"
import SessionActions from "@/components/staff/booking/SessionActions.vue"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ sessionId: string | null }>()
const emit = defineEmits<{ addBooking: [string] }>()

const dbs = useDb()
const me = useSession()
const { t, L, eur, day, stampShort } = useI18n()

const s = computed(() => dbs.db.sessions.find((x) => x.id === props.sessionId))
const sport = computed(() => dbs.db.sports.find((x) => x.id === s.value?.sportId))
const instructor = computed(() => dbs.db.instructors.find((i) => i.id === s.value?.instructorId))
const bookings = computed(() => (s.value ? sessionBookings(dbs.db, s.value.id, true).sort((a, b) => Number(a.status === "cancelled") - Number(b.status === "cancelled")) : []))
const seats = computed(() => bookings.value.filter((b) => b.status === "booked" || b.status === "completed").reduce((n, b) => n + b.seats, 0))
const capacity = computed(() => (s.value ? sessionCapacity(dbs.db, s.value) : 0))
const end = computed(() => (s.value ? fromMin(toMin(s.value.start) + s.value.durationMin) : ""))
const paidVisible = computed(() => seesPaidOf(me.role, me.instructorId, s.value))
const money = computed(() => seesMoney(me.role))
const canJoin = computed(() => !!s.value && s.value.status === "scheduled" && s.value.type === "group" && seats.value < capacity.value && money.value)

function participantInfo(clientId: string | null) {
  const c = clientId ? dbs.db.clients.find((x) => x.id === clientId) : undefined
  if (!c || !s.value) return null
  const lv = c.levels[s.value.sportId]
  return { level: lv ? t(`level.${lv}`) : null, note: c.notes[0] ?? null, noShows: c.noShows }
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent class="w-full overflow-y-auto sm:max-w-lg">
      <template v-if="s">
        <SheetHeader class="space-y-1 p-0 pr-8">
          <div class="flex items-center gap-2">
            <span class="flex size-9 items-center justify-center rounded-md text-white" :style="{ background: SPORT_COLOR[s.sportId] }"><AppIcon :name="sport?.icon ?? ''" class="size-4.5" /></span>
            <div class="min-w-0">
              <SheetTitle class="truncate text-lg">{{ L(sport?.name) }} · {{ s.start }}–{{ end }}</SheetTitle>
              <SheetDescription>{{ day(s.date) }} · {{ L(dbs.db.bases.find((b) => b.id === s!.baseId)?.name) }}</SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div class="mt-3 flex flex-wrap gap-1.5">
          <StatusPill :status="s.status" />
          <StatusPill status="level" tone="teal" :label="t(`level.${s.level}`)" />
          <StatusPill status="type" tone="slate" :label="t(`type.${s.type}`)" />
          <span class="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-medium"><Users class="size-3" />{{ seats }}/{{ capacity }}</span>
        </div>
        <p class="mt-3 flex items-center gap-2 text-sm">
          <span class="size-2.5 rounded-full" :style="{ background: instructor?.color }" />
          <span class="font-medium">{{ instructor?.name ?? "—" }}</span>
          <span class="text-muted-foreground">· {{ instructor?.phone }}</span>
        </p>
        <p v-if="s.note" class="mt-2 inline-flex items-center gap-1.5 rounded-md bg-info/10 px-2 py-1 text-xs text-info"><CloudRain class="size-3.5" />{{ s.note }}</p>

        <div class="mt-4 flex flex-wrap items-center gap-1.5">
          <SessionActions :session="s" />
          <Button v-if="canJoin" size="sm" variant="outline" @click="emit('addBooking', s.id)"><UserPlus />{{ t("sc.addToGroup") }}</Button>
        </div>

        <h3 class="mt-5 mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t("sc.bookingsInSession", { n: bookings.length }) }}</h3>
        <div class="space-y-2.5">
          <article v-for="b in bookings" :key="b.id" :class="['rounded-lg border p-3', b.status === 'cancelled' && 'opacity-55']">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="text-sm font-semibold">{{ b.code }}</span>
              <StatusPill :status="b.status" />
              <StatusPill v-if="paidVisible && b.status !== 'cancelled'" :status="b.paidBy" />
              <span v-if="money" class="text-xs tabular-nums text-muted-foreground">{{ eur(b.price) }}</span>
              <span v-if="b.instructorChosen && !b.instructorConfirmed && b.status === 'booked'" class="inline-flex items-center gap-1 rounded-md bg-warning/20 px-1.5 py-0.5 text-[11px] font-semibold text-warning-foreground">
                <BadgeAlert class="size-3" />{{ t("sc.flag.toConfirm") }}
              </span>
              <span class="ml-auto text-[11px] text-muted-foreground">{{ t(`sc.source.${b.source}`) }}</span>
            </div>
            <p class="mt-1 text-xs text-muted-foreground">
              {{ t("sc.organizer") }}: <NuxtLink :to="`/staff/clients/${b.clientId}`" class="font-medium text-primary hover:underline">{{ clientName(dbs.db, b.clientId) }}</NuxtLink>
              · {{ t("sc.book.seats") }}: {{ b.seats }}
            </p>
            <ul class="mt-2 space-y-1.5">
              <li v-for="(p, i) in b.participants" :key="i" class="rounded-md bg-muted/50 px-2 py-1.5 text-sm">
                <div class="flex items-center gap-2">
                  <NuxtLink v-if="p.clientId" :to="`/staff/clients/${p.clientId}`" class="truncate font-medium hover:text-primary hover:underline">{{ p.name }}</NuxtLink>
                  <span v-else class="truncate">{{ p.name }}</span>
                  <span v-if="participantInfo(p.clientId)?.level" class="shrink-0 rounded bg-primary/12 px-1.5 text-[11px] font-medium text-primary">{{ participantInfo(p.clientId)?.level }}</span>
                  <span v-if="(participantInfo(p.clientId)?.noShows ?? 0) > 0" class="shrink-0 rounded bg-destructive/12 px-1.5 text-[11px] text-destructive">{{ t("sc.noShows", { n: participantInfo(p.clientId)!.noShows }) }}</span>
                  <span v-if="p.invited && !p.registered" class="ml-auto shrink-0 text-[11px] text-muted-foreground">{{ t("sc.invited") }}</span>
                </div>
                <p v-if="participantInfo(p.clientId)?.note" class="mt-0.5 flex gap-1 text-xs italic text-muted-foreground">
                  <NotebookPen class="mt-0.5 size-3 shrink-0" />
                  <span class="line-clamp-2">{{ participantInfo(p.clientId)!.note!.text }} <span class="not-italic">— {{ participantInfo(p.clientId)!.note!.author }}, {{ stampShort(participantInfo(p.clientId)!.note!.at) }}</span></span>
                </p>
              </li>
            </ul>
            <div v-if="b.status === 'booked' && (money || canWorkSession(me.role, me.instructorId, s))" class="mt-2.5">
              <BookingActions :booking="b" size="xs" />
            </div>
          </article>
        </div>
      </template>
    </SheetContent>
  </Sheet>
</template>
