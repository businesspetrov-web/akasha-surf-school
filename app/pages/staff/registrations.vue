<!-- app/pages/staff/registrations.vue -->
<!-- Review queue of the public registration form (/register): pending / approved / linked /
     rejected. Tap a row for the detail sheet (all data, signature) and the approve / link / reject
     actions. Reception and the manager only. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Baby, CalendarDays, ClipboardPen, Search, TriangleAlert } from "lucide-vue-next"
import type { Registration } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { suggestMatches } from "@/lib/domain/registrations"
import RegistrationSheet from "@/components/staff/registrations/RegistrationSheet.vue"
import RegistrationStatus from "@/components/staff/registrations/RegistrationStatus.vue"
import ShareFormCard from "@/components/staff/registrations/ShareFormCard.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const { t, L, dateShort, stampShort } = useI18n()

type Status = Registration["status"]
const STATUSES: Status[] = ["pending", "approved", "linked", "rejected"]
const tab = ref<Status>("pending")
const q = ref("")
const selected = ref<string | null>(null)
const sheetOpen = ref(false)
const myBaseOnly = ref(false)

const counts = computed(() => Object.fromEntries(STATUSES.map((s) => [s, dbs.db.registrations.filter((r) => r.status === s).length])) as Record<Status, number>)
const list = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return dbs.db.registrations
    .filter((r) => r.status === tab.value)
    .filter((r) => !myBaseOnly.value || r.baseId === null || r.baseId === session.baseId)
    .filter((r) => !needle || `${r.firstName} ${r.lastName} ${r.email} ${r.phone}`.toLowerCase().includes(needle))
    .map((r) => ({ r, matches: r.status === "pending" ? suggestMatches(dbs.db, r).length : 0 }))
    .sort((a, b) => (tab.value === "pending" ? a.r.createdAt.localeCompare(b.r.createdAt) : (b.r.reviewedAt ?? "").localeCompare(a.r.reviewedAt ?? "")))
})

function openReg(id: string): void {
  selected.value = id
  sheetOpen.value = true
}
const sportNames = (r: Registration): string => r.sports.map((id) => L(dbs.db.sports.find((s) => s.id === id)?.name)).join(", ")
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('reg.staffTitle')" :description="t('reg.staffDesc')" />

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <div class="min-w-0 space-y-3 lg:col-span-2">
        <Tabs v-model="tab">
          <div class="-mx-1 overflow-x-auto px-1">
            <TabsList>
              <TabsTrigger v-for="s in STATUSES" :key="s" :value="s">
                {{ t(`reg.tab.${s}`) }}
                <span class="ml-1 rounded bg-muted px-1.5 text-[11px] tabular-nums">{{ counts[s] }}</span>
              </TabsTrigger>
            </TabsList>
          </div>
        </Tabs>
        <div class="flex flex-wrap items-center gap-3">
          <div class="relative min-w-0 flex-1">
            <Search class="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input v-model="q" class="pl-8" :placeholder="t('reg.search')" />
          </div>
          <label class="inline-flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input v-model="myBaseOnly" type="checkbox" class="size-3.5 accent-[var(--primary)]" />{{ t("reg.myBaseOnly") }}
          </label>
        </div>

        <EmptyState v-if="list.length === 0" :icon="ClipboardPen" :title="t(`reg.empty.${tab}`)" />
        <Card v-else class="divide-y p-0">
          <button v-for="{ r, matches } in list" :key="r.id" type="button" class="flex w-full gap-3 p-3 text-left transition hover:bg-accent/50 sm:p-4" @click="openReg(r.id)">
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p class="font-semibold">{{ r.firstName }} {{ r.lastName }}</p>
                <span class="text-[11px] font-medium uppercase text-muted-foreground">{{ r.lang }}</span>
                <span v-if="matches" class="inline-flex items-center gap-1 rounded bg-warning/15 px-1.5 py-0.5 text-[11px] font-medium text-warning-foreground">
                  <TriangleAlert class="size-3" />{{ t("reg.possibleMatch") }}
                </span>
              </div>
              <p class="truncate text-xs text-muted-foreground">{{ r.phone }} · {{ r.email }}</p>
              <p class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
                <span v-if="r.stayFrom" class="inline-flex items-center gap-1"><CalendarDays class="size-3.5 text-primary" />{{ dateShort(r.stayFrom) }} – {{ dateShort(r.stayTo ?? "") }}</span>
                <span v-if="r.children.length" class="inline-flex items-center gap-1"><Baby class="size-3.5 text-primary" />{{ r.children.length }}</span>
                <span class="text-muted-foreground">{{ sportNames(r) }}</span>
              </p>
            </div>
            <div class="flex shrink-0 flex-col items-end gap-1">
              <RegistrationStatus :status="r.status" />
              <span class="text-[11px] tabular-nums text-muted-foreground">{{ stampShort(r.reviewedAt ?? r.createdAt) }}</span>
            </div>
          </button>
        </Card>
      </div>

      <div class="space-y-4">
        <ShareFormCard />
        <p class="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">{{ t("reg.howItWorks") }}</p>
      </div>
    </div>

    <RegistrationSheet v-model:open="sheetOpen" :registration-id="selected" />
  </div>
</template>
