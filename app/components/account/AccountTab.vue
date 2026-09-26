<!-- app/components/account/AccountTab.vue -->
<!-- The client's single running tab in real time (lessons, rentals, café, co-working…): paid and
     due, and "pay the rest online" through the mock payment page → payBalance. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CheckCircle2, CircleDashed, Receipt, Wallet } from "lucide-vue-next"
import { Button } from "@/components/ui/button"
import { Dialog, DialogDescription, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { balanceOf, payBalance } from "@/lib/domain/tab"

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, eur, stampShort } = useI18n()

const bal = computed(() => (session.client ? balanceOf(dbs.db, session.client.id) : null))
const entries = computed(() => (bal.value ? [...bal.value.entries].reverse() : []))
const payOpen = ref(false)

function pay(channel: "card" | "apple_pay" | "google_pay"): void {
  const c = session.client
  const last = bal.value?.unpaid.at(-1)
  if (!c || !last) return
  const baseId = last.baseId
  const res = run((db, actor) => payBalance(db, actor, c.id, "online", baseId, channel), "acct.paidToast")
  if (res) payOpen.value = false
}
</script>

<template>
  <div v-if="bal" class="space-y-4">
    <div class="grid grid-cols-3 gap-2">
      <div class="rounded-xl border bg-card p-3">
        <p class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{{ t("common.total") }}</p>
        <p class="mt-1 text-lg font-extrabold tabular-nums sm:text-2xl">{{ eur(bal.total) }}</p>
      </div>
      <div class="rounded-xl border bg-card p-3">
        <p class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{{ t("acct.paid") }}</p>
        <p class="mt-1 text-lg font-extrabold tabular-nums text-success sm:text-2xl">{{ eur(bal.paid) }}</p>
      </div>
      <div class="rounded-xl border p-3" :class="bal.due > 0 ? 'border-warning/50 bg-warning/10' : 'bg-card'">
        <p class="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{{ t("acct.due") }}</p>
        <p class="mt-1 text-lg font-extrabold tabular-nums sm:text-2xl">{{ eur(bal.due) }}</p>
      </div>
    </div>

    <div v-if="bal.due > 0" class="flex flex-col gap-3 rounded-2xl bg-brand-indigo p-4 text-white sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p class="font-semibold">{{ t("acct.payRestTitle", { amount: eur(bal.due) }) }}</p>
        <p class="text-xs text-white/70">{{ bal.oldDue > 0 ? t("acct.oldDue", { amount: eur(bal.oldDue) }) : t("acct.payRestText") }}</p>
      </div>
      <Button class="h-11 bg-brand-sun font-bold text-brand-indigo hover:bg-brand-sun/90" @click="payOpen = true">
        <Wallet class="size-4" />{{ t("acct.payOnline") }}
      </Button>
    </div>

    <EmptyState v-if="entries.length === 0" :icon="Receipt" :title="t('acct.tabEmpty')" />
    <ul v-else class="divide-y overflow-hidden rounded-2xl border bg-card">
      <li v-for="e in entries" :key="e.id" class="flex items-center gap-3 px-4 py-3">
        <component :is="e.paymentId ? CheckCircle2 : CircleDashed" :class="['size-4 shrink-0', e.paymentId ? 'text-success' : 'text-warning']" />
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">{{ e.description }}</p>
          <p class="text-xs text-muted-foreground">{{ stampShort(e.at) }} · {{ t(`source.${e.source}`) }} · {{ e.paymentId ? t("acct.paidShort") : t("acct.dueShort") }}</p>
        </div>
        <p class="shrink-0 text-sm font-semibold tabular-nums" :class="e.amount < 0 ? 'text-success' : ''">{{ eur(e.amount) }}</p>
      </li>
    </ul>

    <Dialog v-model:open="payOpen">
      <DialogScrollContent class="max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t("acct.payOnline") }}</DialogTitle>
          <DialogDescription>{{ t("acct.payDialogText") }}</DialogDescription>
        </DialogHeader>
        <SiteMockPayment :amount="bal.due" :label="t('acct.tabLabel')" @paid="pay" />
      </DialogScrollContent>
    </Dialog>
  </div>
</template>
