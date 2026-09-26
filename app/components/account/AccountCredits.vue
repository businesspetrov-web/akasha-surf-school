<!-- app/components/account/AccountCredits.vue -->
<!-- Cancellation credits (vouchers): amount, used, left and the expiry — always the season end. -->
<script setup lang="ts">
import { computed } from "vue"
import { Ticket } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { creditAvailable } from "@/lib/domain/credits"
import { money, today } from "@/lib/domain/core"

const dbs = useDb()
const session = useSession()
const { t, eur, dateShort, stampShort } = useI18n()

const list = computed(() =>
  session.client ? dbs.db.credits.filter((c) => c.clientId === session.client!.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) : [],
)
const available = computed(() => (session.client ? creditAvailable(dbs.db, session.client.id) : 0))
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-rented/90 to-brand-indigo p-5 text-white">
      <div>
        <p class="text-xs font-medium uppercase tracking-wider text-white/70">{{ t("acct.creditAvailable") }}</p>
        <p class="mt-1 text-3xl font-extrabold tabular-nums">{{ eur(available) }}</p>
        <p class="mt-1 text-xs text-white/70">{{ t("acct.creditRule", { until: dateShort(dbs.db.settings.seasonEnd) }) }}</p>
      </div>
      <Ticket class="size-10 shrink-0 text-brand-sun" />
    </div>
    <EmptyState v-if="list.length === 0" :icon="Ticket" :title="t('acct.noCredits')" :description="t('acct.noCreditsText')" />
    <ul v-else class="divide-y overflow-hidden rounded-2xl border bg-card">
      <li v-for="c in list" :key="c.id" class="flex items-center gap-3 px-4 py-3" :class="c.expiresOn < today(dbs.db) ? 'opacity-50' : ''">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{{ c.reason }}</p>
          <p class="text-xs text-muted-foreground">
            {{ stampShort(c.createdAt) }} · {{ c.expiresOn < today(dbs.db) ? t("acct.expiredOn", { d: dateShort(c.expiresOn) }) : t("acct.validUntil", { d: dateShort(c.expiresOn) }) }}
          </p>
        </div>
        <div class="shrink-0 text-right">
          <p class="text-sm font-bold tabular-nums">{{ eur(money(c.amount - c.used)) }}</p>
          <p class="text-[11px] text-muted-foreground">{{ t("acct.ofAmount", { amount: eur(c.amount) }) }}</p>
        </div>
      </li>
    </ul>
    <p class="text-xs text-muted-foreground">{{ t("acct.creditHowTo") }}</p>
  </div>
</template>
