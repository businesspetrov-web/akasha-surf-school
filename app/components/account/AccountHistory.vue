<!-- app/components/account/AccountHistory.vue -->
<!-- Past and cancelled bookings: date, sport, type, instructor, paid amount, status. Staff notes
     are never shown to the client. -->
<script setup lang="ts">
import { computed } from "vue"
import { History } from "lucide-vue-next"
import type { Booking } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { paidFor } from "@/lib/domain/bookings"
import { pastBookings } from "@/lib/domain/booking-flow"

const dbs = useDb()
const session = useSession()
const { t, L, eur, dateShort } = useI18n()

const list = computed(() => (session.client ? pastBookings(dbs.db, session.client.id) : []))
function sportOf(b: Booking) {
  return dbs.db.sports.find((s) => s.id === b.sportId)
}
function typeOf(b: Booking): string {
  if (b.kind === "rental") return `${t("acct.rental")} × ${b.seats}`
  const s = b.sessionId ? dbs.db.sessions.find((x) => x.id === b.sessionId) : undefined
  return t(`type.${s?.type ?? "individual"}`)
}
function instructorOf(b: Booking): string {
  const s = b.sessionId ? dbs.db.sessions.find((x) => x.id === b.sessionId) : undefined
  return s ? (dbs.db.instructors.find((i) => i.id === s.instructorId)?.name ?? "—") : "—"
}
function paidLabel(b: Booking): string {
  if (b.paidBy === "package") return t("paid.package")
  if (b.paidBy === "multisport") return t("paid.multisport")
  return eur(paidFor(dbs.db, b.id))
}
</script>

<template>
  <EmptyState v-if="list.length === 0" :icon="History" :title="t('acct.noHistory')" />
  <div v-else class="overflow-hidden rounded-2xl border bg-card">
    <table class="hidden w-full text-sm md:table">
      <thead class="bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
        <tr>
          <th class="px-4 py-2.5 font-semibold">{{ t("common.date") }}</th>
          <th class="px-3 py-2.5 font-semibold">{{ t("common.sport") }}</th>
          <th class="px-3 py-2.5 font-semibold">{{ t("mail.type") }}</th>
          <th class="px-3 py-2.5 font-semibold">{{ t("common.instructor") }}</th>
          <th class="px-3 py-2.5 text-right font-semibold">{{ t("acct.paid") }}</th>
          <th class="px-4 py-2.5 font-semibold">{{ t("common.status") }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="b in list" :key="b.id" class="border-t">
          <td class="px-4 py-2.5 tabular-nums">{{ dateShort(b.date) }} {{ b.start }}</td>
          <td class="px-3 py-2.5 font-medium">{{ L(sportOf(b)?.name) }} <span class="text-xs text-muted-foreground">· {{ t(`level.${b.level}`) }}</span></td>
          <td class="px-3 py-2.5">{{ typeOf(b) }}</td>
          <td class="px-3 py-2.5">{{ instructorOf(b) }}</td>
          <td class="px-3 py-2.5 text-right tabular-nums">{{ paidLabel(b) }}</td>
          <td class="px-4 py-2.5"><StatusPill :status="b.status" /></td>
        </tr>
      </tbody>
    </table>
    <ul class="divide-y md:hidden">
      <li v-for="b in list" :key="b.id" class="flex items-start gap-3 px-4 py-3">
        <span class="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><AppIcon :name="sportOf(b)?.icon ?? 'Waves'" class="size-4" /></span>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold">{{ L(sportOf(b)?.name) }} · {{ typeOf(b) }}</p>
          <p class="text-xs text-muted-foreground">{{ dateShort(b.date) }} {{ b.start }} · {{ instructorOf(b) }}</p>
          <StatusPill :status="b.status" class="mt-1.5" />
        </div>
        <p class="shrink-0 text-sm font-semibold tabular-nums">{{ paidLabel(b) }}</p>
      </li>
    </ul>
  </div>
</template>
