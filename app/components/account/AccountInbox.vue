<!-- app/components/account/AccountInbox.vue -->
<!-- The client's e-mails from the outbox (to his id or address), as an inbox. Booking confirmations
     open the full rendered e-mail. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { ChevronDown, Inbox, Mail, MailOpen } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { clientInbox } from "@/lib/domain/booking-flow"

const dbs = useDb()
const session = useSession()
const { t, stampShort } = useI18n()

const list = computed(() => (session.client ? clientInbox(dbs.db, session.client) : []))
const openId = ref<string | null>(null)
const RICH = ["email.bookingConfirmed", "email.rentalConfirmed"]

function bookingOf(refId: string | null) {
  return refId ? dbs.db.bookings.find((b) => b.id === refId) : undefined
}
// Other areas may add new e-mail kinds; fall back to a generic line instead of showing a raw key.
function bodyOf(subject: string): string {
  const k = `acct.mailBody.${subject}`
  const s = t(k)
  return s === k ? t("acct.mailBodyGeneric") : s
}
function toggle(id: string): void {
  openId.value = openId.value === id ? null : id
}
</script>

<template>
  <EmptyState v-if="list.length === 0" :icon="Inbox" :title="t('acct.inboxEmpty')" />
  <ul v-else class="divide-y overflow-hidden rounded-2xl border bg-card">
    <li v-for="n in list" :key="n.id">
      <button type="button" class="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-muted/50" @click="toggle(n.id)">
        <component :is="openId === n.id ? MailOpen : Mail" class="size-4 shrink-0 text-brand-teal" />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-sm font-semibold">{{ t(n.subject) }}</span>
          <span class="block truncate text-xs text-muted-foreground">{{ n.body || t("acct.noBody") }}</span>
        </span>
        <span class="shrink-0 text-[11px] text-muted-foreground">{{ stampShort(n.at) }}</span>
        <ChevronDown class="size-4 shrink-0 text-muted-foreground transition" :class="openId === n.id ? 'rotate-180' : ''" />
      </button>
      <div v-if="openId === n.id" class="border-t bg-muted/30 p-3 sm:p-4">
        <SiteEmailPreview v-if="RICH.includes(n.subject) && bookingOf(n.refId)" :booking="bookingOf(n.refId)!" />
        <div v-else class="rounded-xl border bg-card p-4 text-sm">
          <p class="text-xs text-muted-foreground">{{ t("mail.from") }}: Akasha Surf School &lt;hello@akasha.demo&gt;</p>
          <p class="mt-2 font-semibold">{{ t(n.subject) }}</p>
          <p class="mt-2">{{ t("mail.hello", { name: session.client?.firstName ?? "" }) }}</p>
          <p class="mt-2 text-muted-foreground">{{ bodyOf(n.subject) }}</p>
          <p v-if="n.body" class="mt-2 rounded-lg bg-muted px-3 py-2 font-mono text-xs">{{ n.body }}</p>
          <p class="mt-3">{{ t("mail.seeYou") }}<br><span class="font-semibold">Akasha Surf School</span></p>
        </div>
      </div>
    </li>
  </ul>
</template>
