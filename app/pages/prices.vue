<!-- app/pages/prices.vue -->
<!-- Public price list: lessons (sport → level → private/group → single/4h/7h), flat-price sports,
     rentals, umbrellas, co-working and the extras (instructor choice, rental insurance). -->
<script setup lang="ts">
import { computed } from "vue"
import { ArrowRight, Info, Laptop, ShieldCheck, Umbrella, UserCheck } from "lucide-vue-next"
import type { Level, LessonType, PriceRow } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"

const dbs = useDb()
const { t, L, eur } = useI18n()
const db = computed(() => dbs.db)

const LEVELS: Level[] = ["beginner", "intermediate", "advanced"]
const TYPES: LessonType[] = ["individual", "group"]

const lessonSports = computed(() => db.value.sports.filter((s) => s.lesson && s.flatPrice === undefined))
const flatSports = computed(() => db.value.sports.filter((s) => s.lesson && s.flatPrice !== undefined))
function row(sportId: string, level: Level, type: LessonType): PriceRow | undefined {
  return db.value.prices.find((p) => p.sportId === sportId && p.level === level && p.type === type)
}
function basesOf(ids: string[]): string {
  return ids.map((id) => L(db.value.bases.find((b) => b.id === id)?.name)).join(" · ")
}
const rentals = computed(() => db.value.rentalPrices)
const umbrellas = computed(() => ({
  set: db.value.spots.find((s) => s.kind === "set")?.price ?? 15,
  shade: db.value.spots.find((s) => s.kind === "shade")?.price ?? 20,
}))
</script>

<template>
  <div>
    <div class="bg-gradient-to-b from-brand-indigo to-brand-indigo/90 text-white">
      <div class="mx-auto max-w-5xl px-4 pb-14 pt-8">
        <p class="text-xs font-semibold uppercase tracking-[0.2em] text-brand-sun">{{ t("prices.eyebrow") }}</p>
        <h1 class="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{{ t("prices.title") }}</h1>
        <p class="mt-1 max-w-2xl text-sm text-white/75">{{ t("prices.subtitle") }}</p>
      </div>
      <SiteWave class="-mt-10 text-background" back="#2bb3b1" />
    </div>

    <div class="mx-auto max-w-5xl space-y-12 px-4 pb-6">
      <!-- Lessons -->
      <section>
        <h2 class="text-xl font-extrabold tracking-tight sm:text-2xl">{{ t("prices.lessons") }}</h2>
        <p class="mt-1 text-sm text-muted-foreground">{{ t("prices.lessonsSub") }}</p>
        <div class="mt-5 grid gap-4 lg:grid-cols-2">
          <article v-for="s in lessonSports" :key="s.id" class="overflow-hidden rounded-2xl border bg-card">
            <header class="flex items-center gap-3 border-b bg-muted/40 px-4 py-3">
              <span class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-teal/15 text-brand-teal"><AppIcon :name="s.icon" class="size-5" /></span>
              <div class="min-w-0 flex-1">
                <h3 class="font-bold">{{ L(s.name) }}</h3>
                <p class="truncate text-xs text-muted-foreground">{{ t("wiz.duration", { min: s.durationMin }) }} · {{ basesOf(s.bases) }}</p>
              </div>
              <span v-if="s.groupOnly" class="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">{{ t("wiz.groupOnly") }}</span>
            </header>
            <table class="w-full text-sm">
              <thead>
                <tr class="text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th class="px-3 py-2 text-left font-semibold sm:px-4" />
                  <th class="px-1.5 py-2 text-right font-semibold">{{ t("prices.single") }}</th>
                  <th class="px-1.5 py-2 text-right font-semibold">{{ t("prices.pack4") }}</th>
                  <th class="px-3 py-2 text-right font-semibold sm:px-4">{{ t("prices.pack7") }}</th>
                </tr>
              </thead>
              <tbody>
                <template v-for="l in LEVELS" :key="l">
                  <tr class="border-t bg-muted/20">
                    <td colspan="4" class="px-3 py-1.5 text-xs font-bold text-brand-indigo sm:px-4 dark:text-brand-sun">{{ t(`level.${l}`) }}</td>
                  </tr>
                  <template v-for="ty in TYPES" :key="ty">
                    <tr v-if="row(s.id, l, ty)" class="border-t border-dashed">
                      <td class="px-3 py-2 text-muted-foreground sm:px-4">{{ t(`type.${ty}`) }}</td>
                      <td class="px-1.5 py-2 text-right font-semibold tabular-nums">{{ eur(row(s.id, l, ty)!.single) }}</td>
                      <td class="px-1.5 py-2 text-right tabular-nums">{{ eur(row(s.id, l, ty)!.pack4) }}</td>
                      <td class="px-3 py-2 text-right tabular-nums sm:px-4">{{ eur(row(s.id, l, ty)!.pack7) }}</td>
                    </tr>
                  </template>
                </template>
              </tbody>
            </table>
          </article>
        </div>
        <ul class="mt-4 space-y-1.5 text-sm text-muted-foreground">
          <li class="flex items-start gap-2"><Info class="mt-0.5 size-4 shrink-0 text-brand-teal" />{{ t("prices.noteIndividual") }}</li>
          <li class="flex items-start gap-2"><Info class="mt-0.5 size-4 shrink-0 text-brand-teal" />{{ t("prices.notePackages") }}</li>
          <li class="flex items-start gap-2"><Info class="mt-0.5 size-4 shrink-0 text-brand-teal" />{{ t("prices.noteGear") }}</li>
        </ul>
      </section>

      <!-- Flat-price activities -->
      <section v-if="flatSports.length">
        <h2 class="text-xl font-extrabold tracking-tight sm:text-2xl">{{ t("prices.flat") }}</h2>
        <div class="mt-5 grid gap-4 sm:grid-cols-2">
          <article v-for="s in flatSports" :key="s.id" class="flex items-center gap-4 rounded-2xl border bg-card p-4">
            <span class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-indigo text-brand-sun"><AppIcon :name="s.icon" class="size-6" /></span>
            <div class="min-w-0 flex-1">
              <h3 class="font-bold">{{ L(s.name) }}</h3>
              <p class="text-xs text-muted-foreground">{{ t("prices.flatMeta", { h: s.durationMin / 60, bases: basesOf(s.bases) }) }}</p>
              <p v-if="s.id === 'diving'" class="mt-1 text-xs text-muted-foreground">{{ t("prices.divingNote") }}</p>
            </div>
            <p class="shrink-0 text-right">
              <span class="block text-xl font-extrabold tabular-nums">{{ eur(s.flatPrice) }}</span>
              <span class="block text-[11px] text-muted-foreground">{{ t("wiz.perPerson") }}</span>
            </p>
          </article>
        </div>
      </section>

      <!-- Rentals -->
      <section>
        <h2 class="text-xl font-extrabold tracking-tight sm:text-2xl">{{ t("prices.rentals") }}</h2>
        <p class="mt-1 text-sm text-muted-foreground">{{ t("prices.rentalsSub") }}</p>
        <div class="mt-5 overflow-hidden rounded-2xl border bg-card">
          <table class="w-full text-sm">
            <thead>
              <tr class="bg-muted/40 text-[11px] uppercase tracking-wide text-muted-foreground">
                <th class="px-3 py-2.5 text-left font-semibold sm:px-4">{{ t("prices.equipment") }}</th>
                <th class="px-2 py-2.5 text-right font-semibold">{{ t("common.perHour") }}</th>
                <th class="px-3 py-2.5 text-right font-semibold sm:px-4">{{ t("common.perDay") }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="r in rentals" :key="`${r.kind}-${r.tier}`" class="border-t">
                <td class="px-3 py-2.5 sm:px-4">
                  <span class="block font-medium">{{ t(`equip.${r.kind}`) }}</span>
                  <span v-if="r.tier" class="block text-xs text-muted-foreground">{{ t(`tier.${r.tier}`) }}</span>
                </td>
                <td class="px-2 py-2.5 text-right font-semibold tabular-nums">{{ eur(r.hour) }}</td>
                <td class="px-3 py-2.5 text-right tabular-nums sm:px-4">{{ eur(r.day) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul class="mt-4 space-y-1.5 text-sm text-muted-foreground">
          <li class="flex items-start gap-2"><Info class="mt-0.5 size-4 shrink-0 text-brand-teal" />{{ t("prices.noteWindsurf") }}</li>
          <li class="flex items-start gap-2"><Info class="mt-0.5 size-4 shrink-0 text-brand-teal" />{{ t("prices.noteOpen") }}</li>
        </ul>
      </section>

      <!-- Beach & extras -->
      <section class="grid gap-4 md:grid-cols-2">
        <article class="rounded-2xl bg-gradient-to-br from-brand-sun to-[#f5b53b] p-5 text-brand-indigo">
          <Umbrella class="size-6" />
          <h2 class="mt-2 text-lg font-extrabold">{{ t("prices.umbrellas") }}</h2>
          <dl class="mt-3 space-y-2 text-sm">
            <div class="flex justify-between gap-3"><dt>{{ t("prices.umbrellaSet") }}</dt><dd class="font-bold tabular-nums">{{ eur(umbrellas.set) }}</dd></div>
            <div class="flex justify-between gap-3"><dt>{{ t("prices.umbrellaShade") }}</dt><dd class="font-bold tabular-nums">{{ eur(umbrellas.shade) }}</dd></div>
          </dl>
          <p class="mt-3 text-xs opacity-80">{{ t("prices.umbrellaNote") }}</p>
          <NuxtLink to="/umbrellas" class="mt-3 inline-flex items-center gap-1 text-sm font-bold">{{ t("home.reserveSpot") }}<ArrowRight class="size-4" /></NuxtLink>
        </article>
        <article class="rounded-2xl border bg-card p-5">
          <Laptop class="size-6 text-brand-teal" />
          <h2 class="mt-2 text-lg font-extrabold">{{ t("home.coworkTitle") }}</h2>
          <dl class="mt-3 space-y-2 text-sm">
            <div class="flex justify-between gap-3"><dt>{{ t("prices.coworkDay") }}</dt><dd class="font-bold tabular-nums">{{ eur(db.settings.coworkDayPrice) }}</dd></div>
            <div class="flex justify-between gap-3"><dt>{{ t("prices.coworkPack") }}</dt><dd class="font-bold tabular-nums">{{ eur(db.settings.coworkPackPrice) }}</dd></div>
          </dl>
          <p class="mt-3 text-xs text-muted-foreground">{{ t("prices.coworkNote") }}</p>
        </article>
        <article class="rounded-2xl border bg-card p-5">
          <UserCheck class="size-6 text-brand-teal" />
          <h2 class="mt-2 text-lg font-extrabold">{{ t("prices.instructorChoice", { fee: eur(db.settings.instructorChoiceFee) }) }}</h2>
          <p class="mt-1 text-sm text-muted-foreground">{{ t("prices.instructorChoiceText") }}</p>
          <p class="mt-2 text-xs font-medium text-warning-foreground dark:text-warning">{{ t("prices.temporary") }}</p>
        </article>
        <article class="rounded-2xl border bg-card p-5">
          <ShieldCheck class="size-6 text-brand-teal" />
          <h2 class="mt-2 text-lg font-extrabold">{{ t("prices.insurance", { fee: eur(db.settings.rentalInsuranceFee) }) }}</h2>
          <p class="mt-1 text-sm text-muted-foreground">{{ t("prices.insuranceText") }}</p>
          <p class="mt-2 text-xs font-medium text-warning-foreground dark:text-warning">{{ t("prices.temporary") }}</p>
        </article>
      </section>

      <div class="rounded-2xl bg-brand-indigo p-6 text-center text-white">
        <p class="text-lg font-extrabold">{{ t("prices.ctaTitle") }}</p>
        <p class="mt-1 text-sm text-white/75">{{ t("prices.ctaText") }}</p>
        <Button as-child class="mt-4 h-12 bg-brand-sun px-6 text-base font-bold text-brand-indigo hover:bg-brand-sun/90">
          <NuxtLink to="/book">{{ t("site.navBook") }}<ArrowRight class="size-4" /></NuxtLink>
        </Button>
      </div>
    </div>
  </div>
</template>
