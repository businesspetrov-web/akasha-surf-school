<!-- app/pages/staff/payments.vue -->
<!-- Payments & balances: the payment register (filters, totals by method, CSV export), open balances
     (outstanding vs money on account, family grouping) and quick partial / advance payments.
     Reception sees only its base and today / this week; the manager everything. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { HandCoins, PiggyBank } from "lucide-vue-next"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import PaymentRegister from "@/components/staff/payments/PaymentRegister.vue"
import BalancesPanel from "@/components/staff/payments/BalancesPanel.vue"
import LedgerPaymentDialog from "@/components/staff/payments/LedgerPaymentDialog.vue"

definePageMeta({ layout: "staff" })

const me = useSession()
const { t } = useI18n()

const allowed = computed(() => me.role === "manager" || me.role === "reception")
const tab = ref("register")
const dlgOpen = ref(false)
const dlgKind = ref<"partial" | "advance">("partial")
function openDlg(k: "partial" | "advance"): void {
  dlgKind.value = k
  dlgOpen.value = true
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('pay.pageTitle')" :description="me.role === 'manager' ? t('pay.pageDescManager') : t('pay.pageDescReception')">
      <template v-if="allowed" #actions>
        <div class="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" @click="openDlg('partial')"><HandCoins />{{ t("pay.partial.title") }}</Button>
          <Button size="sm" @click="openDlg('advance')"><PiggyBank />{{ t("pay.advance.title") }}</Button>
          <InfoHint :text="t('pay.rulesHint')" />
        </div>
      </template>
    </PageHeader>

    <EmptyState v-if="!allowed" :title="t('common.forbidden')" />
    <Tabs v-else v-model="tab" class="space-y-4">
      <TabsList class="inline-flex h-auto w-max gap-1 rounded-xl p-1">
        <TabsTrigger value="register" class="rounded-lg px-3 py-2">{{ t("pay.tab.register") }}</TabsTrigger>
        <TabsTrigger value="balances" class="rounded-lg px-3 py-2">{{ t("pay.tab.balances") }}</TabsTrigger>
      </TabsList>
      <TabsContent value="register"><PaymentRegister /></TabsContent>
      <TabsContent value="balances"><BalancesPanel /></TabsContent>
    </Tabs>

    <LedgerPaymentDialog v-model:open="dlgOpen" :kind="dlgKind" />
  </div>
</template>
