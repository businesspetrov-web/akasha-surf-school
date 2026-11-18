<!-- app/pages/staff/instructors.vue -->
<!-- Instructors (manager): status today, days off for the next 14 days (they block bookings),
     commission % per lesson type, the monthly commission estimate and saved month totals. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CalendarOff, Coins, GraduationCap, UserCheck } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { today } from "@/lib/domain/core"
import { commissionFor, instructorStatus } from "@/lib/domain/instructors"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import InstructorCard from "@/components/staff/instructors/InstructorCard.vue"
import CommissionDialog from "@/components/staff/instructors/CommissionDialog.vue"
import CommissionPanel from "@/components/staff/instructors/CommissionPanel.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const { t, L, eur } = useI18n()

const tab = ref("team")
const baseFilter = ref<string>("all")
const editId = ref<string | null>(null)
const editing = computed(() => dbs.db.instructors.find((i) => i.id === editId.value) ?? null)
const commissionOpen = computed({ get: () => !!editId.value, set: (v) => !v && (editId.value = null) })

const list = computed(() =>
  [...dbs.db.instructors]
    .filter((i) => baseFilter.value === "all" || i.baseIds.includes(baseFilter.value as never))
    .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)),
)
const stats = computed(() => {
  const st = dbs.db.instructors.map((i) => instructorStatus(dbs.db, i.id))
  const month = today(dbs.db).slice(0, 7)
  return {
    working: st.filter((s) => s.status === "working").length,
    off: st.filter((s) => s.status === "off").length,
    lessons: st.reduce((n, s) => n + s.lessons, 0),
    commission: dbs.db.instructors.reduce((n, i) => n + commissionFor(dbs.db, i.id, month).amount, 0),
  }
})
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('ins.title')" :description="t('ins.desc')" />

    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatCard :label="t('ins.statWorking')" :value="stats.working" :icon="UserCheck" tone="success" />
      <StatCard :label="t('ins.statOff')" :value="stats.off" :icon="CalendarOff" :tone="stats.off ? 'warning' : 'default'" />
      <StatCard :label="t('ins.statLessons')" :value="stats.lessons" :icon="GraduationCap" />
      <StatCard :label="t('ins.statCommission')" :value="eur(stats.commission)" :icon="Coins" tone="info" :hint="t('ins.statCommissionHint')" />
    </div>

    <Tabs v-model="tab" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <TabsList class="h-11 w-full sm:w-auto">
          <TabsTrigger value="team" class="h-9 flex-1 px-4 sm:flex-none">{{ t("ins.tabTeam") }}</TabsTrigger>
          <TabsTrigger value="commission" class="h-9 flex-1 px-4 sm:flex-none">{{ t("ins.tabCommission") }}</TabsTrigger>
        </TabsList>
        <Select v-if="tab === 'team'" v-model="baseFilter">
          <SelectTrigger class="h-10 w-full sm:w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{{ t("ins.allBases") }}</SelectItem>
            <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <TabsContent value="team" class="space-y-3">
        <EmptyState v-if="!list.length" :icon="UserCheck" :title="t('ins.empty')" />
        <div v-else class="grid gap-3 xl:grid-cols-2">
          <InstructorCard v-for="i in list" :key="i.id" :instructor="i" @commission="editId = $event" />
        </div>
      </TabsContent>

      <TabsContent value="commission">
        <CommissionPanel />
      </TabsContent>
    </Tabs>

    <CommissionDialog v-model:open="commissionOpen" :instructor="editing" />
  </div>
</template>
