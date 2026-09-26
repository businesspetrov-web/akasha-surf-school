<!-- app/pages/events.vue -->
<!-- Public events page: upcoming open events (Paddle Out type) with sign-up. Sign-up needs a client
     login; it closes the day before the event. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CalendarDays, CheckCircle2, Clock, LogIn, MapPin, PartyPopper, Users } from "lucide-vue-next"
import type { SurfEvent } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { childrenOf } from "@/lib/domain/clients"
import { cancelSignup, signupAmount, signupOpen, signupPaid, spotsLeft, upcomingEvents } from "@/lib/domain/events"
import { addDays, fromMin, toMin } from "@/lib/time"

definePageMeta({ layout: "default" })

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, eur, day } = useI18n()

const selected = ref<SurfEvent | null>(null)
const dialogOpen = ref(false)

const family = computed(() => (session.client ? [session.client.id, ...childrenOf(dbs.db, session.client.id).map((c) => c.id)] : []))

const events = computed(() =>
  upcomingEvents(dbs.db)
    .filter((e) => e.status !== "cancelled")
    .map((e) => {
      const mine = dbs.db.eventSignups.filter((s) => s.eventId === e.id && family.value.includes(s.clientId))
      return {
        e,
        left: spotsLeft(dbs.db, e),
        open: signupOpen(dbs.db, e),
        end: fromMin(toMin(e.start) + e.durationMin),
        base: dbs.db.bases.find((b) => b.id === e.baseId),
        mine: mine.map((s) => ({ s, paid: signupPaid(dbs.db, s), amount: signupAmount(e, s.bringOwnBoard), name: dbs.db.clients.find((c) => c.id === s.clientId)?.firstName ?? "" })),
        allIn: family.value.length > 0 && family.value.every((id) => mine.some((s) => s.clientId === id)),
      }
    }),
)

function start(e: SurfEvent): void {
  selected.value = e
  dialogOpen.value = true
}
function cancel(id: string): void {
  run((db, actor) => cancelSignup(db, actor, id), "events.pub.cancelled")
}
</script>

<template>
  <div>
    <section class="relative overflow-hidden bg-brand-indigo text-white">
      <div class="mx-auto max-w-6xl px-4 py-12 sm:py-16">
        <p class="mb-2 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand-sun"><PartyPopper class="size-4" />{{ t("events.pub.eyebrow") }}</p>
        <h1 class="text-3xl font-bold tracking-tight sm:text-4xl">{{ t("events.pub.title") }}</h1>
        <p class="mt-3 max-w-2xl text-white/80">{{ t("events.pub.subtitle") }}</p>
      </div>
    </section>

    <div class="mx-auto max-w-6xl px-4 py-8">
      <div v-if="!session.isClient" class="mb-6 flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <p class="text-sm text-muted-foreground">{{ session.isStaff ? t("events.pub.staffNote") : t("events.pub.loginNote") }}</p>
        <NuxtLink
          v-if="!session.isStaff"
          :to="{ path: '/login', query: { as: 'client', next: '/events' } }"
          class="inline-flex items-center justify-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"
        >
          <LogIn class="size-4" />{{ t("events.pub.loginCta") }}
        </NuxtLink>
      </div>

      <EmptyState v-if="events.length === 0" :icon="PartyPopper" :title="t('events.pub.emptyTitle')" :description="t('events.pub.emptyDesc')" />

      <div class="grid gap-5 md:grid-cols-2">
        <article v-for="x in events" :key="x.e.id" class="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm">
          <div class="flex items-start gap-4 border-b bg-gradient-to-br from-brand-teal/10 to-transparent p-5">
            <div class="flex size-16 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-indigo text-white">
              <span class="text-2xl font-bold leading-none">{{ x.e.date.slice(8, 10) }}</span>
              <span class="text-[11px] uppercase tracking-wide text-brand-sun">{{ day(x.e.date, { month: "long" }).slice(0, 3) }}</span>
            </div>
            <div class="min-w-0">
              <h2 class="text-lg font-bold leading-snug">{{ L(x.e.title) }}</h2>
              <div class="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span class="inline-flex items-center gap-1"><CalendarDays class="size-3.5" />{{ day(x.e.date, { weekday: "long", day: "numeric", month: "long" }) }}</span>
                <span class="inline-flex items-center gap-1"><Clock class="size-3.5" />{{ x.e.start }}–{{ x.end }}</span>
                <span class="inline-flex items-center gap-1"><MapPin class="size-3.5" />{{ L(x.base?.name) }}</span>
              </div>
            </div>
          </div>
          <div class="flex flex-1 flex-col gap-4 p-5">
            <p class="text-sm text-muted-foreground">{{ L(x.e.description) }}</p>
            <dl class="grid grid-cols-3 gap-2 text-sm">
              <div class="rounded-lg bg-muted/60 p-2.5">
                <dt class="text-[11px] text-muted-foreground">{{ t("events.pub.price") }}</dt>
                <dd class="font-semibold">{{ x.e.price > 0 ? eur(x.e.price) : t("events.pub.free") }}</dd>
              </div>
              <div class="rounded-lg bg-muted/60 p-2.5">
                <dt class="text-[11px] text-muted-foreground">{{ t("events.pub.boardRent") }}</dt>
                <dd class="font-semibold">{{ x.e.boardRentalPrice > 0 ? eur(x.e.boardRentalPrice) : t("events.pub.free") }}</dd>
              </div>
              <div class="rounded-lg bg-muted/60 p-2.5">
                <dt class="text-[11px] text-muted-foreground">{{ t("events.pub.spots") }}</dt>
                <dd class="inline-flex items-center gap-1 font-semibold"><Users class="size-3.5" />{{ x.left }} / {{ x.e.capacity }}</dd>
              </div>
            </dl>

            <div v-for="m in x.mine" :key="m.s.id" class="flex flex-wrap items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm">
              <CheckCircle2 class="size-4 text-success" />
              <span class="font-medium">{{ t("events.pub.youAreIn", { name: m.name }) }}</span>
              <span class="text-xs text-muted-foreground">· {{ m.s.bringOwnBoard ? t("events.pub.own") : t("events.pub.rent") }} · {{ eur(m.amount) }} · {{ m.paid ? t("paid.online") : t("events.pub.pay.onsite") }}</span>
              <button v-if="x.open && !m.paid" type="button" class="ml-auto text-xs font-medium text-destructive hover:underline" @click="cancel(m.s.id)">{{ t("events.pub.cancelSignup") }}</button>
            </div>

            <div class="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
              <p class="text-xs text-muted-foreground">
                <template v-if="x.open">{{ t("events.pub.deadline", { date: day(addDays(x.e.date, -1), { day: "numeric", month: "long" }) }) }}</template>
                <template v-else>{{ t("events.pub.closed") }}</template>
              </p>
              <Button v-if="session.isClient" :disabled="!x.open || x.left === 0 || x.allIn" @click="start(x.e)">
                {{ x.left === 0 ? t("events.pub.full") : x.allIn ? t("events.pub.allIn") : t("events.pub.signUp") }}
              </Button>
              <NuxtLink
                v-else-if="!session.isStaff && x.open && x.left > 0"
                :to="{ path: '/login', query: { as: 'client', next: '/events' } }"
                class="inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-semibold hover:bg-accent"
              >
                <LogIn class="size-4" />{{ t("events.pub.loginToSign") }}
              </NuxtLink>
            </div>
          </div>
        </article>
      </div>
    </div>

    <EventSignupDialog v-model:open="dialogOpen" :event="selected" />
  </div>
</template>
