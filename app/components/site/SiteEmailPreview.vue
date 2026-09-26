<!-- app/components/site/SiteEmailPreview.vue -->
<!-- Rendered preview of the confirmation e-mail the client receives for a lesson or a rental
     (production sends the same content from the notification outbox). -->
<script setup lang="ts">
import { computed } from "vue"
import type { Booking } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { paidFor } from "@/lib/domain/bookings"
import { fromMin, toMin } from "@/lib/time"

const props = defineProps<{ booking: Booking }>()
const dbs = useDb()
const { t, L, eur, day, dateShort } = useI18n()

const b = computed(() => props.booking)
const client = computed(() => dbs.db.clients.find((c) => c.id === b.value.clientId))
const sport = computed(() => dbs.db.sports.find((s) => s.id === b.value.sportId))
const base = computed(() => dbs.db.bases.find((x) => x.id === b.value.baseId))
const session = computed(() => (b.value.sessionId ? dbs.db.sessions.find((s) => s.id === b.value.sessionId) : undefined))
const instructor = computed(() => dbs.db.instructors.find((i) => i.id === session.value?.instructorId))
const pkg = computed(() => (b.value.packageId ? dbs.db.packages.find((p) => p.id === b.value.packageId) : undefined))
const paid = computed(() => paidFor(dbs.db, b.value.id))
const isLesson = computed(() => b.value.kind === "lesson")
const end = computed(() => (b.value.durationMin !== null ? fromMin(toMin(b.value.start) + b.value.durationMin) : null))
const subject = computed(() => `${t(isLesson.value ? "email.bookingConfirmed" : "email.rentalConfirmed")} · ${b.value.code}`)

const rows = computed(() => {
  const r: [string, string][] = [
    [t("mail.code"), b.value.code],
    [
      t("common.sport"),
      isLesson.value
        ? `${L(sport.value?.name)} · ${t(`level.${b.value.level}`)}`
        : sport.value?.tiered
          ? `${L(sport.value?.name)} · ${t(`wiz.tier.${b.value.level === "beginner" ? "beginner" : "advanced"}`)}`
          : L(sport.value?.name),
    ],
    [t("common.date"), day(b.value.date, { weekday: "long", day: "numeric", month: "long" })],
    [t("common.time"), end.value ? `${b.value.start} – ${end.value}` : b.value.start],
    [t("common.base"), L(base.value?.name)],
  ]
  if (isLesson.value) {
    r.push([t("mail.type"), `${t(`type.${session.value?.type ?? "individual"}`)} · ${t("mail.people", { n: b.value.seats })}`])
    r.push([
      t("common.instructor"),
      b.value.instructorChosen && !b.value.instructorConfirmed
        ? `${instructor.value?.name ?? "—"} (${t("mail.awaitingConfirm")})`
        : (instructor.value?.name ?? t("mail.autoInstructor")),
    ])
    if (b.value.participants.length > 1) r.push([t("mail.participants"), b.value.participants.map((p) => p.name).join(", ")])
  } else {
    r.push([t("mail.equipment"), `${L(sport.value?.name)} × ${b.value.seats}`])
    r.push([t("mail.insurance"), b.value.insurance ? t("common.yes") : t("common.no")])
  }
  if (b.value.paidBy === "package") r.push([t("mail.payment"), t("paid.package")])
  else r.push([t("mail.payment"), `${eur(paid.value)} · ${t(`paid.${b.value.paidBy}`)}`])
  if (pkg.value) r.push([t("mail.package"), t("mail.packageLine", { left: pkg.value.hours - pkg.value.usedHours, total: pkg.value.hours, until: dateShort(pkg.value.validUntil) })])
  return r
})
</script>

<template>
  <div class="overflow-hidden rounded-2xl border bg-card text-left shadow-sm">
    <div class="space-y-0.5 border-b bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
      <p class="truncate"><span class="font-semibold text-foreground">{{ t("mail.from") }}:</span> Akasha Surf School &lt;hello@akasha.demo&gt;</p>
      <p class="truncate"><span class="font-semibold text-foreground">{{ t("mail.to") }}:</span> {{ client?.email }}</p>
      <p class="truncate"><span class="font-semibold text-foreground">{{ t("mail.subject") }}:</span> {{ subject }}</p>
    </div>
    <div class="bg-brand-indigo px-5 py-4 text-white">
      <AkashaLogo :size="34" with-text />
    </div>
    <div class="space-y-4 px-5 py-5 text-sm">
      <p>{{ t("mail.hello", { name: client?.firstName ?? "" }) }}</p>
      <p>{{ isLesson ? t("mail.introLesson") : t("mail.introRental") }}</p>
      <table class="w-full text-[13px]">
        <tbody>
          <tr v-for="[k, v] in rows" :key="k" class="border-b last:border-0">
            <td class="w-2/5 py-1.5 pr-3 align-top text-muted-foreground">{{ k }}</td>
            <td class="py-1.5 font-medium">{{ v }}</td>
          </tr>
        </tbody>
      </table>
      <div class="rounded-lg bg-brand-teal/10 px-3 py-2.5 text-[13px] text-foreground">
        <p class="font-semibold">{{ t("mail.policyTitle") }}</p>
        <p class="mt-0.5 text-muted-foreground">{{ t(isLesson ? "mail.policy" : "mail.policyRental", { hours: dbs.db.settings.cancelHours, until: dateShort(dbs.db.settings.seasonEnd) }) }}</p>
      </div>
      <p class="text-muted-foreground">{{ isLesson ? t("mail.bringLesson") : t("mail.bringRental") }}</p>
      <p>{{ t("mail.seeYou") }}<br><span class="font-semibold">Akasha Surf School</span></p>
    </div>
    <div class="border-t bg-muted/30 px-5 py-3 text-[11px] text-muted-foreground">{{ t("mail.footer") }}</div>
  </div>
</template>
