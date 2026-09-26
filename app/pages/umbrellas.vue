<!-- app/pages/umbrellas.vue -->
<!-- Public umbrella booking at Perla: pick a date, pick a free number on the beach plan, leave a
     name and phone, reserve — no prepayment, paid on the beach. The spot is held until 1h after the
     chosen arrival time. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { toast } from "vue-sonner"
import { CalendarCheck, CircleCheck, Clock, MapPin, Umbrella, Wallet } from "lucide-vue-next"
import type { UmbrellaReservation } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { baseOf, clientName, nowHm, today } from "@/lib/domain/core"
import { GUEST, holdUntil, releaseExpired, reserveSpot, spotOf, spotState, type SpotState } from "@/lib/domain/umbrellas"
import { fromMin, toMin } from "@/lib/time"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import BeachMap from "@/components/umbrellas/BeachMap.vue"

definePageMeta({ layout: "default" })

const dbs = useDb()
const session = useSession()
const { t, day, eur } = useI18n()

watch(() => dbs.db.settings.demoNow, () => releaseExpired(dbs.db), { immediate: true })

const minDate = computed(() => (today(dbs.db) > dbs.db.settings.seasonStart ? today(dbs.db) : dbs.db.settings.seasonStart))
const date = ref(minDate.value)
const selected = ref<string | null>(null)
const name = ref("")
const phone = ref("")
const arriveBy = ref("")
const done = ref<UmbrellaReservation | null>(null)

// Prefill from the logged-in client.
watch(
  () => session.client,
  (c) => {
    if (c && !name.value) name.value = `${c.firstName} ${c.lastName}`
    if (c && !phone.value) phone.value = c.phone
  },
  { immediate: true },
)

const spots = computed(() => dbs.db.spots.filter((s) => s.baseId === "perla"))
const base = computed(() => baseOf(dbs.db, "perla"))
const dateOk = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(date.value) && date.value >= minDate.value && date.value <= dbs.db.settings.seasonEnd)
const states = computed<Record<string, SpotState>>(() => Object.fromEntries(spots.value.map((s) => [s.id, dateOk.value ? spotState(dbs.db, s.id, date.value) : "reserved"])))
const freeCount = computed(() => Object.values(states.value).filter((s) => s === "free").length)
const spot = computed(() => (selected.value ? spotOf(dbs.db, selected.value) : undefined))

// Arrival times every 30 minutes; today only from now on. The last one leaves an hour of beach.
const times = computed(() => {
  const open = toMin(base.value.open)
  const last = toMin(base.value.close) - 60
  const from = date.value === today(dbs.db) ? Math.max(open, Math.ceil(toMin(nowHm(dbs.db)) / 30) * 30) : open
  const out: string[] = []
  for (let m = from; m <= last; m += 30) out.push(fromMin(m))
  return out
})
watch([date, times], () => {
  if (!times.value.includes(arriveBy.value)) arriveBy.value = times.value.find((x) => x >= "10:00") ?? times.value[0] ?? ""
  if (selected.value && states.value[selected.value] !== "free") selected.value = null
}, { immediate: true })

const phoneOk = computed(() => /^\+?[\d\s()-]{6,}$/.test(phone.value.trim()))
const valid = computed(() => dateOk.value && !!spot.value && states.value[spot.value.id] === "free" && name.value.trim().length >= 2 && phoneOk.value && !!arriveBy.value)

function select(id: string): void {
  if (states.value[id] !== "free") return
  selected.value = selected.value === id ? null : id
}

function reserve(): void {
  if (!valid.value || !spot.value) return
  const actor = session.actor ?? GUEST
  const res = reserveSpot(dbs.db, actor, {
    spotId: spot.value.id,
    date: date.value,
    clientId: session.client?.id ?? null,
    name: name.value,
    phone: phone.value,
    arriveBy: arriveBy.value,
    source: "online",
  })
  if (!res.ok) {
    toast.error(t(res.error, res.params))
    return
  }
  done.value = res.value
  selected.value = null
}
function again(): void {
  done.value = null
}
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 py-8 sm:py-12">
    <div class="mb-6 max-w-2xl">
      <p class="mb-1 text-xs font-semibold uppercase tracking-wider text-primary">{{ t("umb.pubEyebrow") }}</p>
      <h1 class="text-3xl font-extrabold tracking-tight text-brand-indigo sm:text-4xl">{{ t("umb.pubTitle") }}</h1>
      <p class="mt-2 text-muted-foreground">{{ t("umb.pubLead") }}</p>
      <div class="mt-4 flex flex-wrap gap-2 text-sm">
        <span class="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1"><Umbrella class="size-4 text-primary" />{{ t("umb.pubSet", { price: eur(spots.find((s) => s.kind === "set")?.price ?? 15) }) }}</span>
        <span class="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1"><MapPin class="size-4 text-primary" />{{ t("umb.pubShade", { price: eur(spots.find((s) => s.kind === "shade")?.price ?? 20) }) }}</span>
        <span class="inline-flex items-center gap-1.5 rounded-full bg-brand-sun/40 px-3 py-1"><Wallet class="size-4" />{{ t("umb.pubNoPrepay") }}</span>
      </div>
    </div>

    <!-- confirmation -->
    <div v-if="done" class="mx-auto max-w-lg rounded-2xl border bg-card p-6 text-center shadow-sm">
      <div class="mx-auto flex size-14 items-center justify-center rounded-full bg-success/15 text-success"><CircleCheck class="size-8" /></div>
      <h2 class="mt-3 text-xl font-bold">{{ t("umb.pubDoneTitle", { n: spotOf(dbs.db, done.spotId)?.number ?? "" }) }}</h2>
      <p class="mt-1 text-muted-foreground">{{ day(done.date) }} · {{ done.name }}</p>
      <div class="mt-5 rounded-xl bg-brand-indigo p-4 text-white">
        <p class="text-sm text-white/80">{{ t("umb.pubHeldUntil") }}</p>
        <p class="text-3xl font-extrabold tabular-nums text-brand-sun">{{ holdUntil(dbs.db, done) }}</p>
        <p class="mt-1 text-xs text-white/70">{{ t("umb.pubHeldHint", { arrive: done.arriveBy, min: dbs.db.settings.umbrellaHoldMinutes }) }}</p>
      </div>
      <p class="mt-4 text-sm text-muted-foreground">{{ t("umb.pubPayOnSite", { price: eur(spotOf(dbs.db, done.spotId)?.price ?? 0) }) }}</p>
      <Button variant="outline" class="mt-5 h-11" @click="again">{{ t("umb.pubAnother") }}</Button>
    </div>

    <div v-else class="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div class="min-w-0 space-y-3">
        <div class="flex flex-wrap items-end gap-3">
          <div class="space-y-1.5">
            <Label for="pub-date">{{ t("common.date") }}</Label>
            <Input id="pub-date" v-model="date" type="date" :min="minDate" :max="dbs.db.settings.seasonEnd" class="h-11 w-44" />
          </div>
          <p v-if="dateOk" class="pb-2.5 text-sm text-muted-foreground">{{ t("umb.pubFreeCount", { n: freeCount, total: spots.length }) }}</p>
          <p v-else class="pb-2.5 text-sm font-medium text-destructive">{{ t("umb.pubDateInvalid") }}</p>
        </div>
        <BeachMap :spots="spots" :states="states" :selected="selected" public-mode @select="select" />
        <p class="text-xs text-muted-foreground">{{ t("umb.pubMapHint") }}</p>
      </div>

      <div class="h-fit space-y-4 rounded-2xl border bg-card p-5 shadow-sm lg:sticky lg:top-20">
        <div v-if="spot" class="flex items-center gap-3">
          <span class="flex size-12 items-center justify-center rounded-xl bg-brand-indigo text-lg font-extrabold text-white">{{ spot.number }}</span>
          <div>
            <p class="font-semibold">{{ t(spot.kind === "set" ? "umb.set" : "umb.shade") }} №{{ spot.number }}</p>
            <p class="text-xs text-muted-foreground">{{ t(spot.kind === "set" ? "umb.setDesc" : "umb.shadeDesc") }} · {{ eur(spot.price) }}</p>
          </div>
        </div>
        <p v-else class="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">{{ t("umb.pubPick") }}</p>

        <div class="space-y-1.5">
          <Label for="pub-name">{{ t("common.name") }}</Label>
          <Input id="pub-name" v-model="name" class="h-11" autocomplete="name" maxlength="60" />
        </div>
        <div class="space-y-1.5">
          <Label for="pub-phone">{{ t("common.phone") }}</Label>
          <Input id="pub-phone" v-model="phone" type="tel" class="h-11" autocomplete="tel" placeholder="+359 …" />
          <p v-if="phone && !phoneOk" class="text-xs text-destructive">{{ t("client.phoneInvalid") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label class="flex items-center gap-1.5"><Clock class="size-3.5" />{{ t("umb.arriveBy") }}</Label>
          <Select v-model="arriveBy" :disabled="!times.length">
            <SelectTrigger class="h-11"><SelectValue :placeholder="t('umb.pubNoTimes')" /></SelectTrigger>
            <SelectContent>
              <SelectItem v-for="x in times" :key="x" :value="x">{{ x }}</SelectItem>
            </SelectContent>
          </Select>
          <p class="text-xs text-muted-foreground">{{ t("umb.holdHint", { min: dbs.db.settings.umbrellaHoldMinutes }) }}</p>
        </div>
        <Button class="h-12 w-full text-base" :disabled="!valid" @click="reserve"><CalendarCheck class="size-5" />{{ t("umb.pubReserve") }}</Button>
        <p class="text-center text-xs text-muted-foreground">{{ t("umb.pubNoPrepayLong") }}</p>
        <p v-if="session.client" class="text-center text-xs text-muted-foreground">{{ t("umb.pubAs", { name: clientName(dbs.db, session.client.id) }) }}</p>
      </div>
    </div>
  </div>
</template>
