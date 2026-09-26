<!-- app/pages/book.vue -->
<!-- The booking wizard: a lesson or a rental, paid online, confirmed by e-mail. Respects the
     manager's "online booking open" switch and the season. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { CalendarOff, GraduationCap, PhoneCall, Sailboat } from "lucide-vue-next"
import type { BaseId, SportId } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { bookableDates } from "@/lib/domain/booking-flow"
import { cn } from "@/lib/utils"

const route = useRoute()
const router = useRouter()
const dbs = useDb()
const session = useSession()
const { t, dateShort } = useI18n()

const q = (k: string): string | null => (typeof route.query[k] === "string" ? (route.query[k] as string) : null)
const kind = ref<"lesson" | "rental">(q("kind") === "rental" ? "rental" : "lesson")
const initialBase = q("base") as BaseId | null
const initialSport = q("sport") as SportId | null
// Re-mount the wizard when the tab changes so each flow starts clean.
const wizardKey = ref(0)

watch(kind, (k) => {
  wizardKey.value += 1
  router.replace({ query: k === "rental" ? { kind: "rental" } : {} })
})

const closed = computed(() => !dbs.db.settings.onlineBookingOpen)
const noDates = computed(() => bookableDates(dbs.db).length === 0)
</script>

<template>
  <div class="relative">
    <div class="bg-gradient-to-b from-brand-indigo to-brand-indigo/90 text-white">
      <div class="mx-auto max-w-3xl px-4 pb-14 pt-8">
        <p class="text-xs font-semibold uppercase tracking-[0.2em] text-brand-sun">{{ t("wiz.eyebrow") }}</p>
        <h1 class="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{{ t("wiz.title") }}</h1>
        <p class="mt-1 text-sm text-white/75">{{ t("wiz.subtitle") }}</p>
      </div>
      <SiteWave class="-mt-10 text-background" back="#2bb3b1" />
    </div>

    <div class="mx-auto -mt-4 max-w-3xl px-4 pb-10">
      <!-- Staff are logged in: the public wizard books for the logged-in client only. -->
      <div v-if="session.isStaff" class="rounded-2xl border bg-card p-6 text-center">
        <p class="font-semibold">{{ t("wiz.staffTitle") }}</p>
        <p class="mt-1 text-sm text-muted-foreground">{{ t("wiz.staffText") }}</p>
        <Button as-child class="mt-4"><NuxtLink to="/staff">{{ t("site.toStaff") }}</NuxtLink></Button>
      </div>

      <div v-else-if="closed || noDates" class="rounded-2xl border bg-card p-6 text-center sm:p-10">
        <div class="mx-auto flex size-14 items-center justify-center rounded-full bg-brand-sun/25 text-brand-indigo">
          <CalendarOff class="size-7" />
        </div>
        <h2 class="mt-4 text-xl font-bold">{{ closed ? t("wiz.closedTitle") : t("wiz.seasonTitle") }}</h2>
        <p class="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          {{ closed ? t("wiz.closedText") : t("wiz.seasonText", { from: dateShort(dbs.db.settings.seasonStart), to: dateShort(dbs.db.settings.seasonEnd) }) }}
        </p>
        <p class="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-primary"><PhoneCall class="size-4" />+359 888 000 000</p>
        <div class="mt-5 flex flex-wrap justify-center gap-2">
          <Button as-child variant="outline"><NuxtLink to="/umbrellas">{{ t("site.navUmbrellas") }}</NuxtLink></Button>
          <Button as-child variant="outline"><NuxtLink to="/events">{{ t("site.navEvents") }}</NuxtLink></Button>
        </div>
      </div>

      <template v-else>
        <div class="mb-6 grid grid-cols-2 gap-1 rounded-2xl border bg-card p-1 shadow-sm" role="tablist">
          <button
            v-for="k in (['lesson', 'rental'] as const)"
            :key="k"
            type="button"
            role="tab"
            :aria-selected="kind === k"
            :class="cn('flex h-12 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition', kind === k ? 'bg-primary text-primary-foreground shadow' : 'text-muted-foreground hover:text-foreground')"
            @click="kind = k"
          >
            <component :is="k === 'lesson' ? GraduationCap : Sailboat" class="size-4" />{{ k === "lesson" ? t("wiz.tabLesson") : t("wiz.tabRental") }}
          </button>
        </div>

        <SiteBookLesson v-if="kind === 'lesson'" :key="`l${wizardKey}`" :initial-base="wizardKey === 0 ? initialBase : null" :initial-sport="wizardKey === 0 ? initialSport : null" />
        <SiteBookRental v-else :key="`r${wizardKey}`" :initial-base="wizardKey === 0 ? initialBase : null" :initial-sport="wizardKey === 0 ? initialSport : null" />
      </template>
    </div>
  </div>
</template>
