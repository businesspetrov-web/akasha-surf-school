<!-- app/components/staff/payments/BalancesPanel.vue -->
<!-- Every client whose balance is not zero: outstanding (owes) vs money on account (advances), with
     an optional family grouping (parent + children in one row). Reception sees clients with open
     lines at its base; the manager all clients. Quick partial payment / advance per row. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { ChevronDown, HandCoins, PiggyBank, TriangleAlert, Users } from "lucide-vue-next"
import type { BaseId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { clientName, money } from "@/lib/domain/core"
import { familyBalance, openBalances } from "@/lib/domain/ledger"
import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import FamilyBalanceView from "./FamilyBalanceView.vue"
import LedgerPaymentDialog from "./LedgerPaymentDialog.vue"

const dbs = useDb()
const me = useSession()
const { t, eur } = useI18n()

const isManager = computed(() => me.role === "manager")
const baseId = computed<BaseId | null>(() => (isManager.value ? null : (me.staffUser?.baseId ?? me.baseId)))
const family = ref(false)
const q = ref("")
const show = ref<"all" | "owed" | "account">("all")

const list = computed(() => openBalances(dbs.db, { baseId: baseId.value }))
const totals = computed(() => ({
  owed: money(list.value.filter((x) => x.due > 0).reduce((n, x) => n + x.due, 0)),
  account: money(list.value.filter((x) => x.due < 0).reduce((n, x) => n - x.due, 0)),
  owedCount: list.value.filter((x) => x.due > 0).length,
  accountCount: list.value.filter((x) => x.due < 0).length,
}))

interface Row {
  id: string
  name: string
  due: number
  oldDue: number
  members: number
  isFamily: boolean
}
const rows = computed<Row[]>(() => {
  let out: Row[]
  if (!family.value) {
    out = list.value.map((x) => ({ id: x.clientId, name: x.name, due: x.due, oldDue: x.oldDue, members: 1, isFamily: false }))
  } else {
    const seen = new Map<string, Row>()
    for (const x of list.value) {
      const root = x.parentId ?? x.clientId
      if (seen.has(root)) continue
      const fam = familyBalance(dbs.db, root)
      seen.set(root, {
        id: root,
        name: clientName(dbs.db, root),
        due: fam.due,
        oldDue: fam.members.reduce((n, m) => n + m.balance.oldDue, 0),
        members: fam.members.length,
        isFamily: fam.members.length > 1,
      })
    }
    out = [...seen.values()].filter((r) => r.due !== 0 || r.isFamily)
  }
  const needle = q.value.trim().toLowerCase()
  return out
    .filter((r) => (show.value === "owed" ? r.due > 0 : show.value === "account" ? r.due < 0 : true))
    .filter((r) => !needle || r.name.toLowerCase().includes(needle))
    .sort((a, b) => b.due - a.due)
})

const expanded = ref<string | null>(null)
const dlgOpen = ref(false)
const dlgKind = ref<"partial" | "advance">("partial")
const dlgClient = ref<string | null>(null)
function openDlg(kind: "partial" | "advance", id: string): void {
  dlgKind.value = kind
  dlgClient.value = id
  dlgOpen.value = true
}
</script>

<template>
  <div class="space-y-4">
    <div class="grid grid-cols-2 gap-3">
      <StatCard :label="t('pay.outstanding')" :value="eur(totals.owed)" :icon="TriangleAlert" tone="danger" :hint="t('pay.bal.clients', { n: totals.owedCount })" />
      <StatCard :label="t('pay.onAccount')" :value="eur(totals.account)" :icon="PiggyBank" tone="success" :hint="t('pay.bal.clients', { n: totals.accountCount })" />
    </div>

    <Card class="p-0">
      <div class="flex flex-wrap items-center gap-2 p-4 pb-3">
        <Input v-model="q" :placeholder="t('common.search')" class="h-9 w-full sm:w-56" />
        <div class="flex gap-1">
          <Button v-for="s in ['all', 'owed', 'account'] as const" :key="s" size="sm" :variant="show === s ? 'default' : 'outline'" @click="show = s">{{ t(`pay.bal.show.${s}`) }}</Button>
        </div>
        <label class="ml-auto inline-flex cursor-pointer items-center gap-2 text-sm">
          <Switch v-model="family" />
          <Users class="size-4 text-muted-foreground" />{{ t("pay.family.group") }}
        </label>
      </div>
      <p v-if="!rows.length" class="px-4 pb-6 text-sm text-muted-foreground">{{ t("pay.bal.empty") }}</p>
      <ul v-else class="divide-y border-t">
        <li v-for="r in rows" :key="r.id">
          <div class="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
            <button v-if="r.isFamily" type="button" class="rounded p-0.5 hover:bg-accent" :aria-label="t('pay.family.title')" @click="expanded = expanded === r.id ? null : r.id">
              <ChevronDown :class="cn('size-4 transition-transform', expanded === r.id && 'rotate-180')" />
            </button>
            <NuxtLink :to="`/staff/clients/${r.id}`" class="min-w-0 flex-1 truncate font-medium hover:text-primary hover:underline">{{ r.name }}</NuxtLink>
            <span v-if="r.isFamily" class="inline-flex items-center gap-1 rounded bg-muted px-1.5 text-[11px] text-muted-foreground"><Users class="size-3" />{{ r.members }}</span>
            <span v-if="r.oldDue > 0" class="rounded bg-destructive/10 px-1.5 text-[11px] text-destructive">{{ t("pay.bal.old") }}</span>
            <span :class="cn('w-24 text-right font-semibold tabular-nums', r.due > 0 ? 'text-destructive' : r.due < 0 ? 'text-success' : 'text-muted-foreground')">
              {{ r.due < 0 ? t("pay.bal.plus", { amount: eur(-r.due) }) : eur(r.due) }}
            </span>
            <div class="flex gap-1">
              <Button size="icon-sm" variant="ghost" :disabled="r.due <= 0 && !r.isFamily" :title="t('pay.partial.title')" :aria-label="t('pay.partial.title')" @click="openDlg('partial', r.id)"><HandCoins class="size-4" /></Button>
              <Button size="icon-sm" variant="ghost" :title="t('pay.advance.title')" :aria-label="t('pay.advance.title')" @click="openDlg('advance', r.id)"><PiggyBank class="size-4" /></Button>
            </div>
          </div>
          <div v-if="r.isFamily && expanded === r.id" class="border-t bg-muted/20">
            <FamilyBalanceView :client-id="r.id" />
          </div>
        </li>
      </ul>
    </Card>

    <LedgerPaymentDialog v-model:open="dlgOpen" :kind="dlgKind" :client-id="dlgClient" />
  </div>
</template>
