<!-- app/pages/account/index.vue -->
<!-- The client account: upcoming lessons, tab, packages, credits, history, levels, children,
     profile and the e-mail inbox. The auth middleware keeps non-clients out. -->
<script setup lang="ts">
import { computed } from "vue"
import { useRoute, useRouter } from "vue-router"
import { CalendarDays, LogOut, Plus } from "lucide-vue-next"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { balanceOf } from "@/lib/domain/tab"
import { creditAvailable } from "@/lib/domain/credits"
import { clientInbox, upcomingBookings } from "@/lib/domain/booking-flow"

const TABS = ["upcoming", "tab", "packages", "credits", "history", "levels", "children", "profile", "inbox"] as const
type TabId = (typeof TABS)[number]

const route = useRoute()
const router = useRouter()
const dbs = useDb()
const session = useSession()
const { t, eur, day } = useI18n()

const tab = computed<TabId>({
  get: () => (TABS.includes(route.query.tab as TabId) ? (route.query.tab as TabId) : "upcoming"),
  set: (v) => {
    router.replace({ query: v === "upcoming" ? {} : { tab: v } })
  },
})

const client = computed(() => session.client)
const upcoming = computed(() => (client.value ? upcomingBookings(dbs.db, client.value.id) : []))
const nextOne = computed(() => upcoming.value[0])
const due = computed(() => (client.value ? balanceOf(dbs.db, client.value.id).due : 0))
const credit = computed(() => (client.value ? creditAvailable(dbs.db, client.value.id) : 0))
const inboxCount = computed(() => (client.value ? clientInbox(dbs.db, client.value).length : 0))

function logout(): void {
  session.logout()
  router.push("/")
}
</script>

<template>
  <div v-if="client">
    <div class="bg-gradient-to-br from-brand-indigo to-[#1f7f8f] text-white">
      <div class="mx-auto max-w-5xl px-4 pb-14 pt-8">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <p class="text-xs font-semibold uppercase tracking-[0.2em] text-brand-sun">{{ t("site.myAccount") }}</p>
            <h1 class="mt-1 truncate text-2xl font-extrabold tracking-tight sm:text-3xl">{{ t("acct.hello", { name: client.firstName }) }}</h1>
          </div>
          <div class="flex gap-2">
            <Button as-child class="h-10 bg-brand-sun font-bold text-brand-indigo hover:bg-brand-sun/90">
              <NuxtLink to="/book"><Plus class="size-4" />{{ t("site.navBook") }}</NuxtLink>
            </Button>
            <Button variant="outline" class="h-10 border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" :aria-label="t('common.logout')" @click="logout">
              <LogOut class="size-4" /><span class="hidden sm:inline">{{ t("common.logout") }}</span>
            </Button>
          </div>
        </div>
        <div class="mt-5 grid grid-cols-3 gap-2">
          <button type="button" class="min-w-0 rounded-xl bg-white/10 p-2.5 text-left sm:p-3 backdrop-blur transition hover:bg-white/15" @click="tab = 'upcoming'">
            <p class="truncate text-[10px] uppercase tracking-wide text-white/65 sm:text-[11px]">{{ t("acct.nextLesson") }}</p>
            <p class="mt-0.5 truncate text-sm font-bold">
              <template v-if="nextOne"><CalendarDays class="mr-1 hidden size-3.5 sm:inline" />{{ day(nextOne.date, { day: "numeric", month: "short" }) }} · {{ nextOne.start }}</template>
              <template v-else>—</template>
            </p>
          </button>
          <button type="button" class="min-w-0 rounded-xl bg-white/10 p-2.5 text-left sm:p-3 backdrop-blur transition hover:bg-white/15" @click="tab = 'tab'">
            <p class="truncate text-[10px] uppercase tracking-wide text-white/65 sm:text-[11px]">{{ t("acct.due") }}</p>
            <p class="mt-0.5 text-sm font-bold" :class="due > 0 ? 'text-brand-sun' : ''">{{ eur(due) }}</p>
          </button>
          <button type="button" class="min-w-0 rounded-xl bg-white/10 p-2.5 text-left sm:p-3 backdrop-blur transition hover:bg-white/15" @click="tab = 'credits'">
            <p class="truncate text-[10px] uppercase tracking-wide text-white/65 sm:text-[11px]">{{ t("acct.credit") }}</p>
            <p class="mt-0.5 text-sm font-bold">{{ eur(credit) }}</p>
          </button>
        </div>
      </div>
      <SiteWave class="-mt-10 text-background" back="#2bb3b1" />
    </div>

    <div class="mx-auto max-w-5xl px-4 pb-6">
      <Tabs v-model="tab" class="space-y-5">
        <div class="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          <TabsList class="inline-flex h-auto w-max gap-1 rounded-xl p-1">
            <TabsTrigger v-for="id in TABS" :key="id" :value="id" class="rounded-lg px-3 py-2">
              {{ t(`acct.tab.${id}`) }}
              <span v-if="id === 'upcoming' && upcoming.length" class="ml-1.5 rounded-full bg-primary/15 px-1.5 text-[11px] font-bold text-primary">{{ upcoming.length }}</span>
              <span v-if="id === 'tab' && due > 0" class="ml-1.5 inline-block size-2 rounded-full bg-warning align-middle" />
              <span v-if="id === 'inbox' && inboxCount" class="ml-1.5 rounded-full bg-muted-foreground/15 px-1.5 text-[11px] font-bold">{{ inboxCount }}</span>
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="upcoming"><AccountUpcoming /></TabsContent>
        <TabsContent value="tab"><AccountTab /></TabsContent>
        <TabsContent value="packages"><AccountPackages /></TabsContent>
        <TabsContent value="credits"><AccountCredits /></TabsContent>
        <TabsContent value="history"><AccountHistory /></TabsContent>
        <TabsContent value="levels"><AccountLevels /></TabsContent>
        <TabsContent value="children"><AccountChildren /></TabsContent>
        <TabsContent value="profile"><AccountProfile /></TabsContent>
        <TabsContent value="inbox"><AccountInbox /></TabsContent>
      </Tabs>
    </div>
  </div>
</template>
