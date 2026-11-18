<!-- app/pages/staff/stays.vue -->
<!-- Stays & availability: who is in town on a day, who is available and still needs lessons (with a
     one-click "Book" that opens the booking dialog prefilled with the client), arrivals / departures
     of the next 3 days, and a 14-day strip of how many clients are in town. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CalendarPlus, ChevronLeft, ChevronRight, GraduationCap, LogIn, LogOut, Plane, Plus, Users } from "lucide-vue-next"
import type { BaseId, Level, SportId } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import StaffNewBookingDialog from "@/components/staff/booking/StaffNewBookingDialog.vue"
import StayDialog from "@/components/staff/stays/StayDialog.vue"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { availabilityOn, inTown, inTownCounts, lessonsBookedInStay, movements, needsLessons, type NeedsLessons } from "@/lib/domain/stays"
import { today } from "@/lib/domain/core"
import { addDays } from "@/lib/time"
import { cn } from "@/lib/utils"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const { t, L, day, dateShort } = useI18n()

const date = ref(today(dbs.db))
const base = ref<BaseId | "all">(session.baseId)
const baseId = computed<BaseId | null>(() => (base.value === "all" ? null : base.value))
const isToday = computed(() => date.value === today(dbs.db))

const town = computed(() =>
  inTown(dbs.db, date.value, baseId.value).map((x) => ({
    ...x,
    booked: lessonsBookedInStay(dbs.db, x.stay),
    av: availabilityOn(dbs.db, x.client.id, date.value),
  })),
)
const needs = computed(() => needsLessons(dbs.db, date.value, baseId.value))
const moves = computed(() => movements(dbs.db, date.value, 3, baseId.value))
const strip = computed(() => {
  const days = inTownCounts(dbs.db, addDays(date.value, -3), 14, baseId.value)
  const max = Math.max(1, ...days.map((d) => d.count))
  return days.map((d) => ({ ...d, pct: Math.round((d.count / max) * 100) }))
})

function levelsOf(x: NeedsLessons): { sport: string; level: Level }[] {
  return (Object.entries(x.levels) as [SportId, Level][]).map(([id, level]) => ({ sport: L(dbs.db.sports.find((s) => s.id === id)?.name), level }))
}

// "Book": the existing reception dialog, prefilled with client, base, date and the client's first
// sport with a level at that base.
const bookOpen = ref(false)
const prefill = ref<{ clientId: string; baseId: BaseId; date: string; sportId?: SportId; level?: Level } | null>(null)
function book(x: NeedsLessons): void {
  const b: BaseId = x.stay.baseId ?? baseId.value ?? session.baseId
  const sport = (Object.keys(x.levels) as SportId[]).find((id) => dbs.db.sports.some((s) => s.id === id && s.lesson && s.bases.includes(b)))
  prefill.value = { clientId: x.client.id, baseId: b, date: date.value, ...(sport ? { sportId: sport, level: x.levels[sport] } : {}) }
  bookOpen.value = true
}
const canBook = computed(() => session.role === "manager" || session.role === "reception")
const stayOpen = ref(false)

const PART_TONE = { morning: "bg-brand-sun/30 text-brand-indigo", afternoon: "bg-info/12 text-info", all: "bg-primary/12 text-primary" } as const
const dayShort = (d: string): string => day(d, { weekday: "short", day: "numeric" })
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('stays.title')" :description="t('stays.desc')">
      <template #actions>
        <Button @click="stayOpen = true"><Plus class="size-4" />{{ t("stays.addStay") }}</Button>
      </template>
    </PageHeader>

    <!-- Date switcher + base -->
    <div class="flex flex-wrap items-center gap-2">
      <div class="flex items-center gap-1">
        <Button variant="outline" size="icon" :aria-label="t('stays.prevDay')" @click="date = addDays(date, -1)"><ChevronLeft class="size-4" /></Button>
        <Input v-model="date" type="date" class="w-40" :aria-label="t('common.date')" />
        <Button variant="outline" size="icon" :aria-label="t('stays.nextDay')" @click="date = addDays(date, 1)"><ChevronRight class="size-4" /></Button>
      </div>
      <Button v-if="!isToday" variant="ghost" size="sm" @click="date = today(dbs.db)">{{ t("common.today") }}</Button>
      <Select v-model="base">
        <SelectTrigger class="w-40"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{{ t("stays.allBases") }}</SelectItem>
          <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
        </SelectContent>
      </Select>
      <span class="text-sm font-medium text-muted-foreground">{{ day(date) }}</span>
    </div>

    <!-- 14-day strip -->
    <Card class="gap-2 p-4">
      <p class="text-xs font-medium text-muted-foreground">{{ t("stays.stripTitle") }}</p>
      <div class="grid items-end gap-1" style="grid-template-columns: repeat(14, minmax(0, 1fr))">
        <button
          v-for="d in strip"
          :key="d.date"
          type="button"
          class="group flex flex-col items-center gap-1"
          :title="t('stays.stripTip', { date: dateShort(d.date), n: d.count })"
          @click="date = d.date"
        >
          <span class="text-[10px] font-semibold tabular-nums">{{ d.count }}</span>
          <div class="flex h-16 w-full items-end rounded bg-muted/50">
            <div :class="cn('w-full rounded transition-all', d.date === date ? 'bg-brand-indigo' : 'bg-primary/60 group-hover:bg-primary')" :style="{ height: `${Math.max(d.pct, 4)}%` }" />
          </div>
          <span :class="cn('text-[10px] leading-tight text-muted-foreground', d.date === date && 'font-bold text-foreground')">{{ dayShort(d.date) }}</span>
        </button>
      </div>
    </Card>

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard :label="t('stays.statInTown')" :value="town.length" :icon="Users" />
      <StatCard :label="t('stays.statNeeds')" :value="needs.length" :icon="GraduationCap" tone="warning" />
      <StatCard :label="t('stays.statArrive')" :value="moves.filter((m) => m.kind === 'arrive').length" :icon="LogIn" tone="info" />
      <StatCard :label="t('stays.statLeave')" :value="moves.filter((m) => m.kind === 'leave').length" :icon="LogOut" />
    </div>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <!-- Needs lessons -->
      <Card class="gap-0 p-0 lg:col-span-2">
        <div class="flex items-center justify-between gap-2 border-b px-4 py-3">
          <h2 class="flex items-center gap-2 font-semibold"><GraduationCap class="size-4 text-primary" />{{ t("stays.needsTitle") }}</h2>
          <InfoHint :text="t('stays.needsHint')" />
        </div>
        <EmptyState v-if="needs.length === 0" :icon="GraduationCap" :title="t('stays.needsEmpty')" class="border-0" />
        <div v-else class="divide-y">
          <div v-for="x in needs" :key="x.stay.id" class="flex flex-wrap items-center gap-3 px-4 py-3">
            <div class="min-w-0 flex-1">
              <NuxtLink :to="`/staff/clients/${x.client.id}`" class="font-semibold hover:underline">{{ x.client.firstName }} {{ x.client.lastName }}</NuxtLink>
              <p class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                <span :class="cn('rounded px-1.5 py-0.5 font-medium', PART_TONE[x.part])">{{ t(`stays.part.${x.part}`) }}{{ x.explicit ? "" : ` · ${t("stays.assumed")}` }}</span>
                <span class="text-muted-foreground">{{ t("stays.until", { date: dateShort(x.stay.to) }) }}</span>
                <span v-for="lv in levelsOf(x)" :key="lv.sport" class="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">{{ lv.sport }}: {{ t(`level.${lv.level}`) }}</span>
              </p>
            </div>
            <div class="text-right">
              <p class="text-lg font-bold tabular-nums leading-none">{{ x.remaining }}</p>
              <p class="text-[11px] text-muted-foreground">{{ t("stays.remaining", { booked: x.booked, wanted: x.stay.lessonsWanted }) }}</p>
            </div>
            <Button v-if="canBook" size="sm" @click="book(x)"><CalendarPlus class="size-4" />{{ t("stays.book") }}</Button>
          </div>
        </div>
      </Card>

      <!-- Arriving / leaving -->
      <Card class="gap-0 p-0">
        <div class="border-b px-4 py-3">
          <h2 class="flex items-center gap-2 font-semibold"><Plane class="size-4 text-primary" />{{ t("stays.movesTitle") }}</h2>
        </div>
        <EmptyState v-if="moves.length === 0" :icon="Plane" :title="t('stays.movesEmpty')" class="border-0" />
        <ul v-else class="divide-y">
          <li v-for="m in moves" :key="`${m.stay.id}-${m.kind}`" class="flex items-center gap-3 px-4 py-2.5">
            <component :is="m.kind === 'arrive' ? LogIn : LogOut" :class="cn('size-4 shrink-0', m.kind === 'arrive' ? 'text-success' : 'text-muted-foreground')" />
            <div class="min-w-0 flex-1">
              <NuxtLink :to="`/staff/clients/${m.client.id}`" class="block truncate text-sm font-medium hover:underline">{{ m.client.firstName }} {{ m.client.lastName }}</NuxtLink>
              <p class="text-xs text-muted-foreground">{{ m.kind === "arrive" ? t("stays.arrives") : t("stays.leaves") }} · {{ day(m.date) }}</p>
            </div>
          </li>
        </ul>
      </Card>
    </div>

    <!-- In town -->
    <Card class="gap-0 p-0">
      <div class="border-b px-4 py-3">
        <h2 class="flex items-center gap-2 font-semibold"><Users class="size-4 text-primary" />{{ isToday ? t("stays.inTownToday") : t("stays.inTownOn", { date: dateShort(date) }) }}</h2>
      </div>
      <EmptyState v-if="town.length === 0" :icon="Users" :title="t('stays.inTownEmpty')" class="border-0" />
      <div v-else class="divide-y">
        <div v-for="x in town" :key="x.stay.id" class="grid grid-cols-1 gap-1 px-4 py-2.5 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-4">
          <div class="min-w-0">
            <NuxtLink :to="`/staff/clients/${x.client.id}`" class="font-medium hover:underline">{{ x.client.firstName }} {{ x.client.lastName }}</NuxtLink>
            <p class="truncate text-xs text-muted-foreground">
              {{ dateShort(x.stay.from) }} – {{ dateShort(x.stay.to) }} · {{ x.stay.baseId ? L(dbs.db.bases.find((b) => b.id === x.stay.baseId)?.name) : t("stays.anyBase") }}<template v-if="x.stay.accommodation"> · {{ x.stay.accommodation }}</template>
            </p>
          </div>
          <span class="text-xs tabular-nums">{{ t("stays.lessonsProgress", { booked: x.booked, wanted: x.stay.lessonsWanted }) }}</span>
          <span :class="cn('w-fit rounded px-1.5 py-0.5 text-xs font-medium', x.av ? PART_TONE[x.av.part] : 'bg-muted text-muted-foreground')">
            {{ x.av ? t(`stays.part.${x.av.part}`) : t("stays.notAvailable") }}
          </span>
        </div>
      </div>
    </Card>

    <StaffNewBookingDialog v-if="canBook" v-model:open="bookOpen" :prefill="prefill" />
    <StayDialog v-model:open="stayOpen" :default-base="baseId" />
  </div>
</template>
