<!-- app/components/staff/dashboard/DashAlerts.vue -->
<!-- Reception's "needs attention" list for the base and the demo day: chosen instructors to confirm,
     rentals ending / overdue, umbrella holds expired, old debts, packages expiring, reminders due. -->
<script setup lang="ts">
import { computed } from "vue"
import { BadgeCheck, Bell, CircleCheck, Clock, PackageX, Send, Umbrella, Wallet, Waves } from "lucide-vue-next"
import { toast } from "vue-sonner"
import type { BaseId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { confirmInstructor } from "@/lib/domain/bookings"
import { clientName } from "@/lib/domain/core"
import { expiringPackages, instructorOfBooking, oldDebtors, overdueUmbrellas, pendingConfirmations, remindersDue, rentalAlerts, sendReminders } from "@/lib/domain/schedule"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const props = defineProps<{ baseId: BaseId }>()
const emit = defineEmits<{ openBooking: [string] }>()

const dbs = useDb()
const run = useRun()
const { t, L, eur, dateShort } = useI18n()

const confirms = computed(() => pendingConfirmations(dbs.db, props.baseId))
const rentals = computed(() => rentalAlerts(dbs.db, props.baseId, 5))
const umbrellas = computed(() => overdueUmbrellas(dbs.db, props.baseId))
const debtors = computed(() => oldDebtors(dbs.db, props.baseId).slice(0, 6))
const packages = computed(() => expiringPackages(dbs.db, 2).filter((p) => dbs.db.bookings.some((b) => b.packageId === p.id && b.baseId === props.baseId)))
const reminders = computed(() => remindersDue(dbs.db, props.baseId, 180))
const dueNow = computed(() => reminders.value.filter((r) => r.inMin <= 0).length)
const count = computed(() => confirms.value.length + rentals.value.length + umbrellas.value.length + debtors.value.length + packages.value.length + reminders.value.length)

const sportName = (id: string): string => L(dbs.db.sports.find((s) => s.id === id)?.name)

function confirm(id: string): void {
  run((db, actor) => confirmInstructor(db, actor, id), "sc.confirmed")
}
function send(): void {
  const n = run((db, actor) => sendReminders(db, actor, props.baseId))
  if (n !== null) toast.success(t("sc.dash.remindersSent", { n }))
}
</script>

<template>
  <Card class="gap-0 py-0">
    <CardHeader class="flex flex-row items-center justify-between border-b px-4 py-3">
      <CardTitle class="text-base">{{ t("sc.dash.alerts") }}</CardTitle>
      <span :class="cn('rounded-full px-2 py-0.5 text-xs font-semibold', count ? 'bg-warning/20 text-warning-foreground' : 'bg-success/15 text-success')">{{ count }}</span>
    </CardHeader>
    <CardContent class="divide-y p-0 text-sm">
      <p v-if="!count" class="flex items-center gap-2 px-4 py-6 text-muted-foreground"><CircleCheck class="size-4 text-success" />{{ t("sc.dash.allClear") }}</p>

      <!-- confirm chosen instructor -->
      <section v-if="confirms.length" class="px-4 py-3">
        <h4 class="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning-foreground"><BadgeCheck class="size-3.5 text-warning" />{{ t("sc.dash.toConfirm") }}</h4>
        <ul class="space-y-1.5">
          <li v-for="b in confirms" :key="b.id" class="flex items-center gap-2">
            <button type="button" class="min-w-0 flex-1 truncate text-left hover:text-primary" @click="emit('openBooking', b.id)">
              <span class="font-medium">{{ clientName(dbs.db, b.clientId) }}</span>
              <span class="text-muted-foreground"> · {{ sportName(b.sportId) }} · {{ dateShort(b.date).slice(0, 5) }} {{ b.start }} · {{ instructorOfBooking(dbs.db, b)?.name }}</span>
            </button>
            <Button size="xs" @click="confirm(b.id)">{{ t("common.confirm") }}</Button>
          </li>
        </ul>
      </section>

      <!-- rentals -->
      <section v-if="rentals.length" class="px-4 py-3">
        <h4 class="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-destructive"><Waves class="size-3.5" />{{ t("sc.dash.rentals") }}</h4>
        <ul class="space-y-1">
          <li v-for="r in rentals" :key="r.booking.id" class="flex items-center gap-2">
            <button type="button" class="min-w-0 flex-1 truncate text-left hover:text-primary" @click="emit('openBooking', r.booking.id)">
              <span class="font-medium">{{ clientName(dbs.db, r.booking.clientId) }}</span>
              <span class="text-muted-foreground"> · {{ sportName(r.booking.sportId) }} × {{ r.booking.seats }}</span>
            </button>
            <span :class="cn('shrink-0 rounded px-1.5 text-xs font-semibold', r.minutesLeft < 0 ? 'bg-destructive/12 text-destructive' : 'bg-warning/20 text-warning-foreground')">
              {{ r.minutesLeft < 0 ? t("sc.dash.overdue", { m: -r.minutesLeft }) : t("sc.dash.endsIn", { m: r.minutesLeft }) }}
            </span>
          </li>
        </ul>
        <NuxtLink to="/staff/rentals" class="mt-1.5 inline-block text-xs text-primary hover:underline">{{ t("sc.act.openRentals") }} →</NuxtLink>
      </section>

      <!-- umbrellas -->
      <section v-if="umbrellas.length" class="px-4 py-3">
        <h4 class="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-warning-foreground"><Umbrella class="size-3.5 text-warning" />{{ t("sc.dash.umbrellas") }}</h4>
        <ul class="space-y-1">
          <li v-for="u in umbrellas" :key="u.reservation.id" class="flex items-center gap-2">
            <span class="flex size-6 shrink-0 items-center justify-center rounded bg-muted text-xs font-bold">{{ u.number }}</span>
            <span class="min-w-0 flex-1 truncate">{{ u.reservation.name }} <span class="text-muted-foreground">· {{ t("sc.dash.arriveBy", { time: u.reservation.arriveBy }) }}</span></span>
            <span class="shrink-0 text-xs text-muted-foreground">{{ t("sc.dash.releasedAt", { time: u.releaseAt }) }}</span>
          </li>
        </ul>
        <NuxtLink to="/staff/umbrellas" class="mt-1.5 inline-block text-xs text-primary hover:underline">{{ t("sc.dash.openUmbrellas") }} →</NuxtLink>
      </section>

      <!-- old debt -->
      <section v-if="debtors.length" class="px-4 py-3">
        <h4 class="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-destructive"><Wallet class="size-3.5" />{{ t("sc.dash.oldDebt") }}</h4>
        <ul class="space-y-1">
          <li v-for="d in debtors" :key="d.client.id" class="flex items-center gap-2">
            <NuxtLink :to="`/staff/clients/${d.client.id}`" class="min-w-0 flex-1 truncate font-medium hover:text-primary">{{ d.client.firstName }} {{ d.client.lastName }}</NuxtLink>
            <span class="shrink-0 tabular-nums font-semibold text-destructive">{{ eur(d.oldDue) }}</span>
          </li>
        </ul>
      </section>

      <!-- packages -->
      <section v-if="packages.length" class="px-4 py-3">
        <h4 class="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-info"><PackageX class="size-3.5" />{{ t("sc.dash.packages") }}</h4>
        <ul class="space-y-1">
          <li v-for="p in packages" :key="p.id" class="flex items-center gap-2">
            <NuxtLink :to="`/staff/clients/${p.clientId}`" class="min-w-0 flex-1 truncate font-medium hover:text-primary">{{ clientName(dbs.db, p.clientId) }}</NuxtLink>
            <span class="shrink-0 text-xs text-muted-foreground">{{ sportName(p.sportId) }} · {{ t("sc.pkg.left", { n: p.hours - p.usedHours }) }} · {{ t("sc.pkg.until", { date: dateShort(p.validUntil) }) }}</span>
          </li>
        </ul>
      </section>

      <!-- reminders -->
      <section v-if="reminders.length" class="px-4 py-3">
        <div class="mb-2 flex items-center justify-between gap-2">
          <h4 class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Bell class="size-3.5" />{{ t("sc.dash.reminders") }}</h4>
          <Button v-if="dueNow" size="xs" variant="outline" @click="send"><Send />{{ t("sc.dash.sendNow", { n: dueNow }) }}</Button>
        </div>
        <ul class="max-h-44 space-y-1 overflow-y-auto">
          <li v-for="r in reminders" :key="r.booking.id + r.kind" class="flex items-center gap-2">
            <span :class="cn('shrink-0 rounded px-1.5 text-[11px] font-semibold', r.kind === '2h' ? 'bg-info/12 text-info' : 'bg-muted text-muted-foreground')">{{ r.kind }}</span>
            <span class="min-w-0 flex-1 truncate">{{ clientName(dbs.db, r.booking.clientId) }} <span class="text-muted-foreground">· {{ sportName(r.booking.sportId) }} {{ r.booking.start }}</span></span>
            <span :class="cn('inline-flex shrink-0 items-center gap-1 text-xs', r.inMin <= 0 ? 'font-semibold text-warning-foreground' : 'text-muted-foreground')">
              <Clock class="size-3" />{{ r.inMin <= 0 ? t("sc.dash.dueNow") : r.sendAt.slice(11, 16) }}
            </span>
          </li>
        </ul>
      </section>
    </CardContent>
  </Card>
</template>
