<!-- app/components/staff/booking/BookingDetailSheet.vue -->
<!-- Side sheet with every detail of one booking (lesson or rental) and the same actions as on the
     day board. Money only for reception/manager; paid status for an instructor only on own lessons. -->
<script setup lang="ts">
import { computed } from "vue"
import { BadgeAlert, CalendarRange, ShieldCheck } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { clientName } from "@/lib/domain/core"
import { paidFor } from "@/lib/domain/bookings"
import { SPORT_COLOR, seesMoney, seesPaidOf } from "@/lib/domain/schedule"
import { fromMin, toMin } from "@/lib/time"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import StatusPill from "@/components/shared/StatusPill.vue"
import AppIcon from "@/components/shared/AppIcon.vue"
import BookingActions from "./BookingActions.vue"
import SessionActions from "./SessionActions.vue"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ bookingId: string | null }>()

const dbs = useDb()
const me = useSession()
const { t, L, eur, day, stampShort } = useI18n()

const b = computed(() => dbs.db.bookings.find((x) => x.id === props.bookingId))
const sess = computed(() => (b.value?.sessionId ? dbs.db.sessions.find((s) => s.id === b.value!.sessionId) : undefined))
const sport = computed(() => dbs.db.sports.find((s) => s.id === b.value?.sportId))
const instructor = computed(() => dbs.db.instructors.find((i) => i.id === sess.value?.instructorId))
const money = computed(() => seesMoney(me.role))
const paidVisible = computed(() => (b.value?.kind === "rental" ? money.value : seesPaidOf(me.role, me.instructorId, sess.value)))
const end = computed(() => (b.value && b.value.durationMin !== null ? fromMin(toMin(b.value.start) + b.value.durationMin) : null))
const pkg = computed(() => (b.value?.packageId ? dbs.db.packages.find((p) => p.id === b.value!.packageId) : undefined))
const createdBy = computed(() => {
  const id = b.value?.createdBy
  return dbs.db.staff.find((s) => s.id === id)?.name ?? (id && dbs.db.clients.some((c) => c.id === id) ? clientName(dbs.db, id) : (id ?? "—"))
})
function levelOf(clientId: string | null): string | null {
  if (!clientId || !b.value) return null
  const lv = dbs.db.clients.find((c) => c.id === clientId)?.levels[b.value.sportId]
  return lv ? t(`level.${lv}`) : null
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent class="w-full overflow-y-auto sm:max-w-lg">
      <template v-if="b">
        <SheetHeader class="space-y-1 p-0 pr-8">
          <div class="flex items-center gap-2">
            <span class="flex size-8 items-center justify-center rounded-md text-white" :style="{ background: SPORT_COLOR[b.sportId] }"><AppIcon :name="sport?.icon ?? ''" class="size-4" /></span>
            <SheetTitle class="text-lg">{{ b.code }} · {{ L(sport?.name) }}</SheetTitle>
          </div>
          <SheetDescription>
            {{ b.kind === "lesson" ? t("sc.kind.lesson") : t("sc.kind.rental") }} · {{ L(dbs.db.bases.find((x) => x.id === b!.baseId)?.name) }}
          </SheetDescription>
          <div class="flex flex-wrap gap-1.5 pt-1">
            <StatusPill :status="b.status" />
            <StatusPill v-if="paidVisible" :status="b.paidBy" />
            <StatusPill v-if="b.instructorChosen && !b.instructorConfirmed && b.status === 'booked'" status="confirm" tone="amber" :label="t('sc.flag.toConfirm')" />
          </div>
        </SheetHeader>

        <dl class="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt class="text-muted-foreground">{{ t("common.date") }}</dt>
          <dd>{{ day(b.date) }} · {{ b.start }}<template v-if="end">–{{ end }}</template><template v-else> · {{ t("sc.rental.open") }}</template></dd>
          <dt class="text-muted-foreground">{{ t("common.client") }}</dt>
          <dd><NuxtLink :to="`/staff/clients/${b.clientId}`" class="font-medium text-primary hover:underline">{{ clientName(dbs.db, b.clientId) }}</NuxtLink></dd>
          <template v-if="b.kind === 'lesson'">
            <dt class="text-muted-foreground">{{ t("sc.book.type") }}</dt>
            <dd>{{ t(`level.${b.level}`) }} · {{ sess ? t(`type.${sess.type}`) : "—" }}</dd>
            <dt class="text-muted-foreground">{{ t("common.instructor") }}</dt>
            <dd class="flex items-center gap-1.5">
              <span v-if="instructor" class="size-2 rounded-full" :style="{ background: instructor.color }" />{{ instructor?.name ?? "—" }}
              <span v-if="b.instructorChosen" class="text-xs text-muted-foreground">({{ t("sc.flag.chosen") }})</span>
            </dd>
          </template>
          <dt class="text-muted-foreground">{{ b.kind === "lesson" ? t("sc.book.seats") : t("sc.rental.qty") }}</dt>
          <dd>{{ b.seats }}</dd>
          <template v-if="money">
            <dt class="text-muted-foreground">{{ t("common.price") }}</dt>
            <dd class="tabular-nums">
              {{ eur(b.price) }}<span v-if="b.status !== 'cancelled'" class="text-muted-foreground"> · {{ t("sc.paidSoFar", { amount: eur(paidFor(dbs.db, b.id)) }) }}</span>
            </dd>
          </template>
          <template v-if="pkg">
            <dt class="text-muted-foreground">{{ t("sc.book.package") }}</dt>
            <dd>{{ t("sc.pkg.label", { used: pkg.usedHours, hours: pkg.hours, until: pkg.validUntil.slice(8, 10) + "." + pkg.validUntil.slice(5, 7) }) }}</dd>
          </template>
          <template v-if="b.kind === 'rental'">
            <dt class="text-muted-foreground">{{ t("sc.rental.insurance") }}</dt>
            <dd class="inline-flex items-center gap-1"><ShieldCheck v-if="b.insurance" class="size-3.5 text-success" />{{ b.insurance ? t("common.yes") : t("common.no") }}</dd>
          </template>
          <dt class="text-muted-foreground">{{ t("sc.col.source") }}</dt>
          <dd>{{ t(`sc.source.${b.source}`) }} · {{ stampShort(b.createdAt) }} · {{ createdBy }}</dd>
          <template v-if="b.cancelledAt">
            <dt class="text-muted-foreground">{{ t("status.cancelled") }}</dt>
            <dd>{{ stampShort(b.cancelledAt) }}</dd>
          </template>
          <template v-if="sess?.note">
            <dt class="text-muted-foreground">{{ t("common.notes") }}</dt>
            <dd class="inline-flex items-center gap-1 text-warning-foreground"><BadgeAlert class="size-3.5 text-warning" />{{ sess.note }}</dd>
          </template>
        </dl>

        <div v-if="b.participants.length > 1 || b.kind === 'lesson'" class="mt-4">
          <p class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t("sc.participants") }}</p>
          <ul class="divide-y rounded-md border text-sm">
            <li v-for="(p, i) in b.participants" :key="i" class="flex items-center justify-between gap-2 px-3 py-1.5">
              <NuxtLink v-if="p.clientId" :to="`/staff/clients/${p.clientId}`" class="truncate text-primary hover:underline">{{ p.name }}</NuxtLink>
              <span v-else class="truncate">{{ p.name }}<span v-if="p.email" class="text-xs text-muted-foreground"> · {{ p.email }}</span></span>
              <span class="shrink-0 text-xs text-muted-foreground">{{ levelOf(p.clientId) ?? (p.invited ? t("sc.invited") : "") }}</span>
            </li>
          </ul>
        </div>

        <div class="mt-5 space-y-2 border-t pt-4">
          <BookingActions :booking="b" />
          <div v-if="sess" class="space-y-1.5">
            <p class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t("sc.wholeSession") }}</p>
            <SessionActions :session="sess" />
          </div>
          <Button v-if="b.kind === 'lesson'" variant="link" size="sm" class="px-0" as-child>
            <NuxtLink :to="{ path: '/staff/schedule', query: { date: b.date, session: b.sessionId ?? undefined } }"><CalendarRange />{{ t("sc.openInSchedule") }}</NuxtLink>
          </Button>
        </div>
      </template>
    </SheetContent>
  </Sheet>
</template>
