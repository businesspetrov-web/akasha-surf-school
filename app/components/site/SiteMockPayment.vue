<!-- app/components/site/SiteMockPayment.vue -->
<!-- Mock of the BORICA card page (+ Apple Pay / Google Pay). Nothing is charged and no card data is
     kept: the form only checks the input looks like a card, then emits `paid` with the channel. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CreditCard, FlaskConical, Loader2, Lock } from "lucide-vue-next"
import type { Payment } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { cardNumberValid, cvcValid, expiryValid, formatCardNumber, formatExpiry } from "@/lib/domain/booking-flow"
import { paymentMethodsOf } from "@/lib/domain/settings2"

const props = defineProps<{ amount: number; label?: string }>()
const emit = defineEmits<{ (e: "paid", channel: NonNullable<Payment["channel"]>): void }>()

const dbs = useDb()
const { t, eur } = useI18n()

const number = ref("")
const holder = ref("")
const expiry = ref("")
const cvc = ref("")
const touched = ref(false)
const busy = ref<Payment["channel"]>(null)

// Only the online methods the manager left on (Settings → Payment methods); all on when unset.
const methods = computed(() => paymentMethodsOf(dbs.db))
const anyWallet = computed(() => methods.value.applePay || methods.value.googlePay)

const valid = computed(() => ({
  number: cardNumberValid(number.value),
  holder: holder.value.trim().length >= 3,
  expiry: expiryValid(expiry.value, dbs.db.settings.demoNow),
  cvc: cvcValid(cvc.value),
}))
const formOk = computed(() => Object.values(valid.value).every(Boolean))

function onNumber(v: string | number): void {
  number.value = formatCardNumber(String(v))
}
function onExpiry(v: string | number): void {
  expiry.value = formatExpiry(String(v))
}
function onCvc(v: string | number): void {
  cvc.value = String(v).replace(/\D/g, "").slice(0, 4)
}

// A short pause so the demo feels like a gateway round-trip.
function pay(channel: NonNullable<Payment["channel"]>): void {
  if (busy.value) return
  if ((channel === "card" && !methods.value.card) || (channel === "apple_pay" && !methods.value.applePay) || (channel === "google_pay" && !methods.value.googlePay)) return
  if (channel === "card") {
    touched.value = true
    if (!formOk.value) return
  }
  busy.value = channel
  setTimeout(() => {
    busy.value = null
    emit("paid", channel)
  }, 700)
}
</script>

<template>
  <div class="overflow-hidden rounded-2xl border bg-card shadow-sm">
    <div class="flex items-center gap-2 bg-amber-100 px-4 py-2 text-xs font-semibold text-amber-900">
      <FlaskConical class="size-4 shrink-0" />{{ t("pay.demoBanner") }}
    </div>
    <div class="flex items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3">
      <div class="min-w-0">
        <p class="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <Lock class="size-3.5" />{{ t("pay.gateway") }}
        </p>
        <p class="truncate text-sm font-medium">{{ t("pay.merchant") }} · {{ label ?? t("pay.order") }}</p>
      </div>
      <p class="shrink-0 text-xl font-extrabold tabular-nums">{{ eur(props.amount) }}</p>
    </div>

    <div class="space-y-4 p-4">
      <p v-if="!methods.card && !anyWallet" class="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">{{ t("pay.noMethods") }}</p>
      <div v-if="anyWallet" :class="['grid gap-2', methods.applePay && methods.googlePay && 'sm:grid-cols-2']">
        <button
          v-if="methods.applePay"
          type="button"
          class="flex h-11 items-center justify-center gap-2 rounded-lg bg-black text-sm font-semibold text-white transition hover:bg-black/85 disabled:opacity-60"
          :disabled="!!busy"
          @click="pay('apple_pay')"
        >
          <Loader2 v-if="busy === 'apple_pay'" class="size-4 animate-spin" />
          {{ t("pay.applePay") }}
        </button>
        <button
          v-if="methods.googlePay"
          type="button"
          class="flex h-11 items-center justify-center gap-2 rounded-lg border bg-white text-sm font-semibold text-neutral-900 transition hover:bg-neutral-50 disabled:opacity-60"
          :disabled="!!busy"
          @click="pay('google_pay')"
        >
          <Loader2 v-if="busy === 'google_pay'" class="size-4 animate-spin" />
          <span v-else class="font-bold"><span class="text-[#4285f4]">G</span></span>{{ t("pay.googlePay") }}
        </button>
      </div>

      <div v-if="anyWallet && methods.card" class="flex items-center gap-3 text-xs text-muted-foreground">
        <span class="h-px flex-1 bg-border" />{{ t("pay.orCard") }}<span class="h-px flex-1 bg-border" />
      </div>

      <form v-if="methods.card" class="space-y-3" novalidate @submit.prevent="pay('card')">
        <div class="space-y-1.5">
          <Label for="pay-number">{{ t("pay.cardNumber") }}</Label>
          <div class="relative">
            <CreditCard class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="pay-number"
              :model-value="number"
              inputmode="numeric"
              autocomplete="off"
              placeholder="4111 1111 1111 1111"
              class="h-11 pl-9 font-mono tracking-wider"
              :aria-invalid="touched && !valid.number"
              @update:model-value="onNumber"
            />
          </div>
          <p v-if="touched && !valid.number" class="text-xs text-destructive">{{ t("pay.errNumber") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="pay-holder">{{ t("pay.holder") }}</Label>
          <Input id="pay-holder" v-model="holder" autocomplete="off" class="h-11" :aria-invalid="touched && !valid.holder" />
          <p v-if="touched && !valid.holder" class="text-xs text-destructive">{{ t("pay.errHolder") }}</p>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <Label for="pay-exp">{{ t("pay.expiry") }}</Label>
            <Input
              id="pay-exp"
              :model-value="expiry"
              inputmode="numeric"
              autocomplete="off"
              placeholder="MM/YY"
              class="h-11 font-mono"
              :aria-invalid="touched && !valid.expiry"
              @update:model-value="onExpiry"
            />
            <p v-if="touched && !valid.expiry" class="text-xs text-destructive">{{ t("pay.errExpiry") }}</p>
          </div>
          <div class="space-y-1.5">
            <Label for="pay-cvc">CVC</Label>
            <Input
              id="pay-cvc"
              :model-value="cvc"
              inputmode="numeric"
              autocomplete="off"
              placeholder="123"
              class="h-11 font-mono"
              :aria-invalid="touched && !valid.cvc"
              @update:model-value="onCvc"
            />
            <p v-if="touched && !valid.cvc" class="text-xs text-destructive">{{ t("pay.errCvc") }}</p>
          </div>
        </div>
        <Button type="submit" class="h-11 w-full text-base font-semibold" :disabled="!!busy || (touched && !formOk)">
          <Loader2 v-if="busy === 'card'" class="size-4 animate-spin" />
          {{ busy === "card" ? t("pay.processing") : t("pay.payNow", { amount: eur(props.amount) }) }}
        </Button>
      </form>
      <p class="text-center text-[11px] text-muted-foreground">{{ t("pay.noCardData") }}</p>
    </div>
  </div>
</template>
