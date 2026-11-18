<!-- app/components/staff/settings/PaymentMethodSettings.vue -->
<!-- Payment methods (cash, card, Apple Pay, Google Pay, bank transfer) and the default rental
     deposit. The online methods drive the buttons on the payment page; at least one of them stays on
     while online booking is open. -->
<script setup lang="ts">
import { computed } from "vue"
import { Card } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { ONLINE_METHOD_KEYS, PAYMENT_METHOD_KEYS, paymentMethodsOf, setPaymentMethod, setRentalDeposit, type PaymentMethodKey } from "@/lib/domain/settings2"

const dbs = useDb()
const run = useRun()
const { t } = useI18n()

const methods = computed(() => paymentMethodsOf(dbs.db))
function toggle(k: PaymentMethodKey, on: boolean): void {
  run((db, actor) => setPaymentMethod(db, actor, k, on), "common.saved")
}
function saveDeposit(v: number): void {
  run((db, actor) => setRentalDeposit(db, actor, v), "common.saved")
}
</script>

<template>
  <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
    <Card class="divide-y p-0">
      <div class="p-4">
        <h3 class="font-semibold">{{ t("settings2.paymentMethods") }}</h3>
        <p class="mt-1 text-sm text-muted-foreground">{{ t("settings2.paymentMethodsHelp") }}</p>
      </div>
      <label v-for="k in PAYMENT_METHOD_KEYS" :key="k" class="flex items-center justify-between gap-4 p-4">
        <span>
          <span class="block font-medium">{{ t(`settings2.pm.${k}`) }}</span>
          <span class="block text-xs text-muted-foreground">{{ ONLINE_METHOD_KEYS.includes(k) ? t("settings2.pmOnline") : t("settings2.pmOnSite") }}</span>
        </span>
        <Switch :model-value="methods[k]" @update:model-value="(v: boolean) => toggle(k, v)" />
      </label>
    </Card>

    <Card class="p-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div class="min-w-0 flex-1">
          <h3 class="font-semibold">{{ t("settings2.rentalDeposit") }}</h3>
          <p class="mt-1 text-sm text-muted-foreground">{{ t("settings2.rentalDepositHelp") }}</p>
        </div>
        <NumberCell :value="dbs.db.settings.rentalDeposit ?? 0" suffix="€" :step="5" :label="t('settings2.rentalDeposit')" @commit="saveDeposit" />
      </div>
    </Card>
  </div>
</template>
