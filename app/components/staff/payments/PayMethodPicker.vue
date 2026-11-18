<!-- app/components/staff/payments/PayMethodPicker.vue -->
<!-- Choose how the money comes in: cash at the desk or online (card / Apple Pay / Google Pay). Only the
     methods switched on in Settings → payment methods are offered. v-model = "cash" | channel. -->
<script setup lang="ts">
import { computed, watch } from "vue"
import { Banknote, CreditCard, Smartphone } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import type { PayChoice } from "@/lib/domain/ledger"
import { cn } from "@/lib/utils"

const model = defineModel<PayChoice>({ default: "cash" })
const dbs = useDb()
const { t } = useI18n()

const options = computed(() => {
  const pm = dbs.db.settings.paymentMethods
  const all: { id: PayChoice; on: boolean; icon: typeof Banknote; label: string }[] = [
    { id: "cash", on: pm?.cash !== false, icon: Banknote, label: t("method.cash") },
    { id: "card", on: pm?.card !== false, icon: CreditCard, label: t("channel.card") },
    { id: "apple_pay", on: pm?.applePay !== false, icon: Smartphone, label: t("channel.apple_pay") },
    { id: "google_pay", on: pm?.googlePay !== false, icon: Smartphone, label: t("channel.google_pay") },
  ]
  return all.filter((o) => o.on)
})
watch(
  options,
  (o) => {
    if (o.length && !o.some((x) => x.id === model.value)) model.value = o[0]!.id
  },
  { immediate: true },
)
</script>

<template>
  <div class="grid grid-cols-2 gap-1.5">
    <button
      v-for="o in options"
      :key="o.id"
      type="button"
      :aria-pressed="model === o.id"
      :class="cn('flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm transition-colors', model === o.id ? 'border-primary bg-primary/8 font-semibold text-primary' : 'hover:bg-accent')"
      @click="model = o.id"
    >
      <component :is="o.icon" class="size-4 shrink-0" />
      <span class="truncate">{{ o.label }}</span>
    </button>
  </div>
</template>
