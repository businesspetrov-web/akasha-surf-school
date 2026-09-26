<!-- app/pages/index.vue -->
<!-- Landing page of the client website: brand hero, the two bases, sports with "from" prices, how
     booking works, upcoming events, umbrellas / co-working teaser and the FAQ. -->
<script setup lang="ts">
import { computed } from "vue"
import { ArrowRight, CalendarDays, CreditCard, Laptop, MailCheck, MapPin, MousePointerClick, Sun, Umbrella, Waves } from "lucide-vue-next"
import { Button } from "@/components/ui/button"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { fromPrice, lessonSportsAt } from "@/lib/domain/booking-flow"
import { today } from "@/lib/domain/core"

const dbs = useDb()
const { t, L, eur, day, dateShort } = useI18n()
const db = computed(() => dbs.db)

const sports = computed(() => db.value.sports)
const events = computed(() =>
  db.value.events
    .filter((e) => e.status === "open" && e.date >= today(db.value))
    .sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`))
    .slice(0, 3),
)
const umbrellaPrices = computed(() => {
  const set = db.value.spots.find((s) => s.kind === "set")?.price ?? 15
  const shade = db.value.spots.find((s) => s.kind === "shade")?.price ?? 20
  return { set, shade }
})
const steps = [
  { icon: MousePointerClick, key: "1" },
  { icon: CreditCard, key: "2" },
  { icon: MailCheck, key: "3" },
  { icon: Sun, key: "4" },
]
const faq = ["cancel", "packages", "individual", "kids", "waiver", "weather", "pay", "level"]
</script>

<template>
  <div>
    <!-- Hero -->
    <section class="relative overflow-hidden bg-gradient-to-br from-brand-indigo via-[#3f3a78] to-[#1f7f8f] text-white">
      <div class="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-brand-sun/90 blur-[2px] sm:-right-10 sm:top-6 sm:size-[26rem]" aria-hidden="true" />
      <div class="pointer-events-none absolute -right-12 -top-12 size-44 rounded-full bg-gradient-to-b from-transparent to-brand-indigo/40 sm:-right-10 sm:top-6 sm:size-[26rem]" aria-hidden="true" />
      <div class="relative mx-auto max-w-6xl px-4 pb-24 pt-14 sm:pb-32 sm:pt-20">
        <p class="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/90 backdrop-blur">
          <MapPin class="size-3.5 text-brand-sun" />{{ t("home.badge") }}
        </p>
        <h1 class="mt-5 max-w-2xl text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
          {{ t("home.title1") }}<br><span class="text-brand-sun">{{ t("home.title2") }}</span>
        </h1>
        <p class="mt-5 max-w-xl text-base text-white/80 sm:text-lg">{{ t("home.lead") }}</p>
        <div class="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button as-child class="h-12 bg-brand-sun px-6 text-base font-bold text-brand-indigo shadow-lg hover:bg-brand-sun/90">
            <NuxtLink to="/book">{{ t("site.navBook") }}<ArrowRight class="size-4" /></NuxtLink>
          </Button>
          <Button as-child variant="outline" class="h-12 border-white/30 bg-white/10 px-6 text-base font-semibold text-white hover:bg-white/20 hover:text-white">
            <NuxtLink to="/prices">{{ t("home.seePrices") }}</NuxtLink>
          </Button>
        </div>
        <p v-if="!db.settings.onlineBookingOpen" class="mt-4 max-w-xl rounded-lg bg-white/10 px-3 py-2 text-sm text-white/90">{{ t("wiz.closedText") }}</p>
        <dl class="mt-10 grid max-w-lg grid-cols-3 gap-4 text-center sm:text-left">
          <div><dt class="text-[11px] uppercase tracking-wider text-white/60">{{ t("home.statBases") }}</dt><dd class="text-2xl font-extrabold">2</dd></div>
          <div><dt class="text-[11px] uppercase tracking-wider text-white/60">{{ t("home.statSports") }}</dt><dd class="text-2xl font-extrabold">{{ sports.length }}</dd></div>
          <div><dt class="text-[11px] uppercase tracking-wider text-white/60">{{ t("home.statSeason") }}</dt><dd class="text-2xl font-extrabold">VI–IX</dd></div>
        </dl>
      </div>
      <SiteWave class="absolute inset-x-0 -bottom-px text-background" back="#2bb3b1" />
    </section>

    <!-- Bases -->
    <section class="mx-auto max-w-6xl px-4 pt-10">
      <h2 class="text-2xl font-extrabold tracking-tight sm:text-3xl">{{ t("home.basesTitle") }}</h2>
      <p class="mt-1 text-sm text-muted-foreground">{{ t("home.basesSub") }}</p>
      <div class="mt-6 grid gap-4 md:grid-cols-2">
        <article v-for="b in db.bases" :key="b.id" class="group relative overflow-hidden rounded-2xl border bg-card p-5 shadow-sm">
          <div class="absolute -right-8 -top-8 size-28 rounded-full bg-brand-teal/10" aria-hidden="true" />
          <div class="relative flex items-start gap-4">
            <span class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-indigo text-brand-sun"><Waves class="size-6" /></span>
            <div class="min-w-0 flex-1">
              <h3 class="text-lg font-bold">{{ L(b.name) }}</h3>
              <p class="text-sm text-muted-foreground">{{ L(b.beach) }} · {{ b.open }}–{{ b.close }}</p>
              <p class="mt-2 text-sm">{{ t(`home.base.${b.id}`) }}</p>
              <div class="mt-3 flex flex-wrap gap-1.5">
                <span v-for="s in lessonSportsAt(db, b.id)" :key="s.id" class="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs font-medium">
                  <AppIcon :name="s.icon" class="size-3.5 text-brand-teal" />{{ L(s.name) }}
                </span>
              </div>
              <NuxtLink :to="{ path: '/book', query: { base: b.id } }" class="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
                {{ t("home.bookHere") }}<ArrowRight class="size-4" />
              </NuxtLink>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- Sports -->
    <section class="mx-auto max-w-6xl px-4 pt-14">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 class="text-2xl font-extrabold tracking-tight sm:text-3xl">{{ t("home.sportsTitle") }}</h2>
          <p class="mt-1 text-sm text-muted-foreground">{{ t("home.sportsSub") }}</p>
        </div>
        <NuxtLink to="/prices" class="text-sm font-semibold text-primary hover:underline">{{ t("home.allPrices") }} →</NuxtLink>
      </div>
      <div class="mt-6 grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 lg:grid-cols-4">
        <NuxtLink
          v-for="s in sports"
          :key="s.id"
          :to="{ path: '/book', query: s.lesson ? { sport: s.id } : { kind: 'rental', sport: s.id } }"
          class="group flex flex-col rounded-2xl border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md"
        >
          <span class="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-teal to-[#1f7f8f] text-white shadow-sm">
            <AppIcon :name="s.icon" class="size-5" />
          </span>
          <span class="mt-3 font-bold">{{ L(s.name) }}</span>
          <span class="text-xs text-muted-foreground">
            {{ s.lesson ? t("wiz.duration", { min: s.durationMin }) : t("home.rentalOnly") }}
            <template v-if="s.bases.length === 1"> · {{ L(db.bases.find((b) => b.id === s.bases[0])?.name) }}</template>
          </span>
          <span class="mt-auto flex items-end justify-between gap-2 pt-3">
            <span class="text-sm font-bold text-brand-indigo dark:text-brand-sun">
              {{ fromPrice(db, s.id) !== null ? t(s.lesson ? "home.from" : "home.fromHour", { price: eur(fromPrice(db, s.id)) }) : "" }}
            </span>
            <ArrowRight class="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" />
          </span>
        </NuxtLink>
      </div>
    </section>

    <!-- How it works -->
    <section class="mt-16 bg-muted/60">
      <div class="mx-auto max-w-6xl px-4 py-12">
        <h2 class="text-2xl font-extrabold tracking-tight sm:text-3xl">{{ t("home.howTitle") }}</h2>
        <ol class="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <li v-for="(s, i) in steps" :key="s.key" class="relative rounded-2xl border bg-card p-5">
            <span class="absolute right-4 top-3 text-4xl font-black text-muted/80 dark:text-white/10">{{ i + 1 }}</span>
            <span class="flex size-10 items-center justify-center rounded-full bg-brand-sun/30 text-brand-indigo dark:text-brand-sun"><component :is="s.icon" class="size-5" /></span>
            <p class="mt-3 font-bold">{{ t(`home.how${s.key}Title`) }}</p>
            <p class="mt-1 text-sm text-muted-foreground">{{ t(`home.how${s.key}Text`) }}</p>
          </li>
        </ol>
        <Button as-child class="mt-8 h-12 px-6 text-base font-semibold">
          <NuxtLink to="/book">{{ t("site.navBook") }}<ArrowRight class="size-4" /></NuxtLink>
        </Button>
      </div>
    </section>

    <!-- Events + umbrellas + co-working -->
    <section class="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 pt-14 lg:grid-cols-3">
      <div class="min-w-0 rounded-2xl border bg-card p-5 lg:col-span-2">
        <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <h2 class="flex items-center gap-2 text-xl font-extrabold tracking-tight"><CalendarDays class="size-5 text-brand-teal" />{{ t("home.eventsTitle") }}</h2>
          <NuxtLink to="/events" class="text-sm font-semibold text-primary hover:underline">{{ t("home.allEvents") }} →</NuxtLink>
        </div>
        <p v-if="events.length === 0" class="mt-4 text-sm text-muted-foreground">{{ t("home.noEvents") }}</p>
        <ul v-else class="mt-4 divide-y">
          <li v-for="e in events" :key="e.id">
            <NuxtLink to="/events" class="flex items-center gap-4 py-3 hover:opacity-80">
              <span class="flex w-14 shrink-0 flex-col items-center rounded-xl bg-brand-indigo py-1.5 text-white">
                <span class="text-[10px] uppercase text-white/70">{{ day(e.date, { month: "short" }) }}</span>
                <span class="text-xl font-extrabold leading-none">{{ Number(e.date.slice(8, 10)) }}</span>
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ L(e.title) }}</span>
                <span class="block truncate text-xs text-muted-foreground">{{ e.start }} · {{ L(db.bases.find((b) => b.id === e.baseId)?.name) }}</span>
              </span>
              <span class="shrink-0 text-sm font-bold">{{ e.price > 0 ? eur(e.price) : t("home.free") }}</span>
            </NuxtLink>
          </li>
        </ul>
      </div>
      <div class="grid gap-4">
        <NuxtLink to="/umbrellas" class="group rounded-2xl bg-gradient-to-br from-brand-sun to-[#f5b53b] p-5 text-brand-indigo shadow-sm transition hover:shadow-md">
          <Umbrella class="size-7" />
          <p class="mt-2 text-lg font-extrabold">{{ t("home.umbrellasTitle") }}</p>
          <p class="text-sm opacity-80">{{ t("home.umbrellasText", { set: eur(umbrellaPrices.set), shade: eur(umbrellaPrices.shade) }) }}</p>
          <p class="mt-3 inline-flex items-center gap-1 text-sm font-bold">{{ t("home.reserveSpot") }}<ArrowRight class="size-4 transition group-hover:translate-x-0.5" /></p>
        </NuxtLink>
        <div class="rounded-2xl border bg-card p-5">
          <Laptop class="size-6 text-brand-teal" />
          <p class="mt-2 text-lg font-extrabold">{{ t("home.coworkTitle") }}</p>
          <p class="text-sm text-muted-foreground">{{ t("home.coworkText", { day: eur(db.settings.coworkDayPrice), pack: eur(db.settings.coworkPackPrice) }) }}</p>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section class="mx-auto max-w-3xl px-4 pt-16">
      <h2 class="text-2xl font-extrabold tracking-tight sm:text-3xl">{{ t("home.faqTitle") }}</h2>
      <Accordion type="single" collapsible class="mt-4 rounded-2xl border bg-card px-4">
        <AccordionItem v-for="k in faq" :key="k" :value="k" class="last:border-b-0">
          <AccordionTrigger class="text-left text-base font-semibold hover:no-underline">{{ t(`home.faq.${k}.q`) }}</AccordionTrigger>
          <AccordionContent class="text-sm text-muted-foreground">
            {{ t(`home.faq.${k}.a`, { hours: db.settings.cancelHours, until: dateShort(db.settings.seasonEnd), fee: eur(db.settings.instructorChoiceFee) }) }}
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </section>
  </div>
</template>
