<!-- app/pages/staff/notifications.vue -->
<!-- The notifications outbox (db.notifications) with filters, plus the rules the system follows.
     Instructors see only their own; reception sees reception + client; the manager sees everything. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Bell, Mail, MessageSquare, Smartphone } from "lucide-vue-next"
import type { Notification } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { cn } from "@/lib/utils"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const { t, L, stampShort } = useI18n()

type Audience = Notification["audience"]
type Channel = Notification["channel"]

const allowed = computed<Audience[]>(() =>
  session.role === "manager" ? ["client", "reception", "manager", "instructor"] : session.role === "reception" ? ["reception", "client"] : ["instructor"],
)
const audience = ref<"all" | Audience>("all")
const channel = ref<"all" | Channel>("all")
const q = ref("")
const limit = ref(50)
watch([audience, channel, q], () => (limit.value = 50))

function recipient(n: Notification): string {
  if (n.audience === "client") {
    const c = dbs.db.clients.find((x) => x.id === n.to || x.email === n.to)
    return c ? `${c.firstName} ${c.lastName}` : n.to
  }
  if (n.audience === "reception") {
    const b = dbs.db.bases.find((x) => x.id === n.to)
    return b ? `${t("notifs.audience.reception")} · ${L(b.name)}` : t("notifs.audience.reception")
  }
  if (n.audience === "instructor") return dbs.db.instructors.find((i) => i.id === n.to)?.name ?? n.to
  return dbs.db.staff.find((s) => s.id === n.to)?.name ?? t("notifs.audience.manager")
}

const visible = computed(() =>
  dbs.db.notifications.filter((n) => {
    if (!allowed.value.includes(n.audience)) return false
    if (session.role === "instructor" && n.to !== session.instructorId) return false
    return true
  }),
)
const filtered = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return visible.value
    .filter((n) => (audience.value === "all" || n.audience === audience.value) && (channel.value === "all" || n.channel === channel.value))
    .map((n) => ({ n, who: recipient(n), subject: t(n.subject) }))
    .filter((x) => !needle || `${x.who} ${x.subject} ${x.n.body}`.toLowerCase().includes(needle))
    .sort((a, b) => b.n.at.localeCompare(a.n.at))
})
const shown = computed(() => filtered.value.slice(0, limit.value))

const ICON = { email: Mail, sms: MessageSquare, app: Smartphone } as const
const TONE: Record<Audience, string> = {
  client: "bg-primary/12 text-primary",
  reception: "bg-info/12 text-info",
  manager: "bg-rented/15 text-rented",
  instructor: "bg-warning/15 text-warning-foreground",
}
const RULES = ["reminder24", "reminder2", "package", "confirm", "changes", "transfer", "chosen", "cash"]
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('notifs.pageTitle')" :description="session.role === 'instructor' ? t('notifs.pageDescInstructor') : t('notifs.pageDesc')" />

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <div class="min-w-0 space-y-3 lg:col-span-2">
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Input v-model="q" :placeholder="t('notifs.search')" class="col-span-2 sm:col-span-1" />
          <Select v-model="audience">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("notifs.allAudiences") }}</SelectItem>
              <SelectItem v-for="a in allowed" :key="a" :value="a">{{ t(`notifs.audience.${a}`) }}</SelectItem>
            </SelectContent>
          </Select>
          <Select v-model="channel">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("notifs.allChannels") }}</SelectItem>
              <SelectItem v-for="c in (['email', 'sms', 'app'] as const)" :key="c" :value="c">{{ t(`notifs.channel.${c}`) }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p class="text-xs text-muted-foreground">{{ t("notifs.count", { n: filtered.length }) }}</p>

        <EmptyState v-if="filtered.length === 0" :icon="Bell" :title="t('notifs.empty')" />
        <Card v-else class="divide-y p-0">
          <div v-for="x in shown" :key="x.n.id" class="flex gap-3 p-3 sm:p-4">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground" :title="t(`notifs.channel.${x.n.channel}`)">
              <component :is="ICON[x.n.channel]" class="size-4" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                <p class="text-sm font-semibold">{{ x.subject }}</p>
                <span :class="cn('rounded px-1.5 py-0.5 text-[10px] font-medium', TONE[x.n.audience])">{{ t(`notifs.audience.${x.n.audience}`) }}</span>
              </div>
              <p class="truncate text-xs text-muted-foreground">→ {{ x.who }}</p>
              <p v-if="x.n.body" class="mt-1 break-words text-sm">{{ x.n.body }}</p>
            </div>
            <span class="shrink-0 text-[11px] tabular-nums text-muted-foreground">{{ stampShort(x.n.at) }}</span>
          </div>
        </Card>
        <div v-if="filtered.length > shown.length" class="text-center">
          <Button variant="outline" size="sm" @click="limit += 50">{{ t("notifs.showMore") }}</Button>
        </div>
      </div>

      <div class="space-y-4">
        <Card class="p-5">
          <h2 class="mb-3 flex items-center gap-2 font-semibold"><Bell class="size-4 text-primary" />{{ t("notifs.rulesTitle") }}</h2>
          <ul class="space-y-2 text-sm">
            <li v-for="r in RULES" :key="r" class="flex gap-2">
              <span class="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />
              <span>{{ t(`notifs.rule.${r}`) }}</span>
            </li>
          </ul>
        </Card>
        <p class="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">{{ t("notifs.demoNote") }}</p>
      </div>
    </div>
  </div>
</template>
