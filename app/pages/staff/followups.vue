<!-- app/pages/staff/followups.vue -->
<!-- Follow-up tasks: Overdue / Today / Upcoming / Done, filter by assignee ("mine" by default for
     reception), quick add with the client picker. Each row links to the client profile and has the
     WhatsApp / Viber / call buttons. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { AlarmClock, CalendarCheck, CalendarClock, CircleCheck, ListTodo, UserRound } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { today } from "@/lib/domain/core"
import { followUpBuckets } from "@/lib/domain/followups"
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import PageHeader from "@/components/app/PageHeader.vue"
import StatCard from "@/components/app/StatCard.vue"
import FollowUpRow from "@/components/staff/followups/FollowUpRow.vue"
import FollowUpQuickAdd from "@/components/staff/followups/FollowUpQuickAdd.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const me = useSession()
const { t } = useI18n()

type Filter = "all" | "mine" | "unassigned"
const filter = ref<Filter>(me.role === "reception" ? "mine" : "all")
const todayIso = computed(() => today(dbs.db))

const live = computed(() => dbs.db.followUps.filter((f) => dbs.db.clients.some((c) => c.id === f.clientId && !c.deleted)))
const list = computed(() =>
  live.value.filter((f) =>
    filter.value === "all" ? true : filter.value === "mine" ? f.assignedTo === me.staffUser?.id : f.assignedTo === null,
  ),
)
const buckets = computed(() => followUpBuckets(list.value, todayIso.value))
const mineOpen = computed(() => live.value.filter((f) => !f.done && f.assignedTo === me.staffUser?.id).length)

const sections = computed(() => [
  { key: "overdue", items: buckets.value.overdue, icon: AlarmClock, tone: "text-destructive" },
  { key: "today", items: buckets.value.today, icon: CalendarCheck, tone: "text-primary" },
  { key: "upcoming", items: buckets.value.upcoming, icon: CalendarClock, tone: "text-brand-indigo" },
  { key: "done", items: buckets.value.done.slice(0, 20), icon: CircleCheck, tone: "text-success" },
] as const)
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('fu.title')" :description="t('fu.desc')" />

    <div class="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
      <StatCard :label="t('fu.stat.overdue')" :value="buckets.overdue.length" :icon="AlarmClock" :tone="buckets.overdue.length ? 'danger' : 'default'" />
      <StatCard :label="t('fu.stat.today')" :value="buckets.today.length" :icon="CalendarCheck" />
      <StatCard :label="t('fu.stat.mine')" :value="mineOpen" :icon="UserRound" tone="info" />
    </div>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <Card class="h-fit gap-0 p-5 lg:order-2">
        <h2 class="mb-4 flex items-center gap-2 font-semibold"><ListTodo class="size-4 text-primary" />{{ t("fu.add") }}</h2>
        <FollowUpQuickAdd id-prefix="fup" />
      </Card>

      <div class="space-y-4 lg:col-span-2">
        <div class="flex flex-wrap gap-1.5" role="group" :aria-label="t('fu.assignee')">
          <Button
            v-for="k in (['mine', 'all', 'unassigned'] as const)"
            :key="k"
            size="sm"
            :variant="filter === k ? 'default' : 'outline'"
            :aria-pressed="filter === k"
            @click="filter = k"
          >
            {{ t(`fu.filter.${k}`) }}
          </Button>
        </div>

        <Card v-for="s in sections" :key="s.key" class="gap-0 p-4">
          <h2 class="flex items-center gap-2 text-sm font-semibold">
            <component :is="s.icon" :class="cn('size-4', s.tone)" />{{ t(`fu.bucket.${s.key}`) }}
            <span class="text-xs font-normal text-muted-foreground tabular-nums">({{ s.key === "done" ? buckets.done.length : s.items.length }})</span>
          </h2>
          <p v-if="!s.items.length" class="py-3 text-sm text-muted-foreground">{{ t(`fu.empty.${s.key}`) }}</p>
          <div v-else class="divide-y">
            <FollowUpRow v-for="f in s.items" :key="f.id" :item="f" />
          </div>
        </Card>
      </div>
    </div>
  </div>
</template>
