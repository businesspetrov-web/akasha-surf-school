<!-- app/components/events/EventSignupDialog.vue -->
<!-- Client sign-up for an event: who (self or a child), rent a board or bring your own, pay online
     (demo payment — nothing is charged) or on site, then a confirmation. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { CheckCircle2, CreditCard, FlaskConical, Mail, Smartphone, Wallet } from "lucide-vue-next"
import type { Payment, SurfEvent } from "@/types/domain"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { childrenOf } from "@/lib/domain/clients"
import { signUp, signupAmount } from "@/lib/domain/events"
import { cn } from "@/lib/utils"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ event: SurfEvent | null }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, eur, day } = useI18n()

const step = ref<"form" | "pay" | "done">("form")
const who = ref<string>("")
const ownBoard = ref(false)
const pay = ref<"online" | "onsite">("online")
const doneAmount = ref(0)

const people = computed(() => {
  const me = session.client
  if (!me) return []
  return [me, ...childrenOf(dbs.db, me.id)].map((c) => ({
    id: c.id,
    name: `${c.firstName} ${c.lastName}`,
    taken: !!props.event && dbs.db.eventSignups.some((s) => s.eventId === props.event!.id && s.clientId === c.id),
  }))
})

watch(open, (v) => {
  if (!v) return
  step.value = "form"
  ownBoard.value = false
  pay.value = "online"
  who.value = people.value.find((p) => !p.taken)?.id ?? ""
})

const amount = computed(() => (props.event ? signupAmount(props.event, ownBoard.value) : 0))
const valid = computed(() => !!props.event && !!who.value && !people.value.find((p) => p.id === who.value)?.taken)

function submit(channel: Payment["channel"] = null): void {
  if (!valid.value || !props.event) return
  const ev = props.event
  const res = run((db, actor) => signUp(db, actor, { eventId: ev.id, clientId: who.value, bringOwnBoard: ownBoard.value, pay: pay.value, channel }))
  if (res) {
    doneAmount.value = amount.value
    step.value = "done"
  }
}
function next(): void {
  if (!valid.value) return
  if (pay.value === "online" && amount.value > 0) step.value = "pay"
  else submit()
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent v-if="event" class="max-h-[92vh] overflow-y-auto sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ step === "done" ? t("events.pub.doneTitle") : L(event.title) }}</DialogTitle>
        <DialogDescription>{{ day(event.date, { weekday: "long", day: "numeric", month: "long" }) }} · {{ event.start }}</DialogDescription>
      </DialogHeader>

      <!-- step 1: details -->
      <div v-if="step === 'form'" class="space-y-5">
        <div v-if="people.length > 1" class="space-y-2">
          <p class="text-sm font-medium">{{ t("events.pub.who") }}</p>
          <div class="grid gap-2">
            <button
              v-for="p in people"
              :key="p.id"
              type="button"
              :disabled="p.taken"
              :class="cn('flex items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm transition disabled:opacity-50', who === p.id ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-primary/50')"
              @click="who = p.id"
            >
              <span class="font-medium">{{ p.name }}</span>
              <span v-if="p.taken" class="text-xs text-muted-foreground">{{ t("events.pub.alreadyIn") }}</span>
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <p class="text-sm font-medium">{{ t("events.pub.board") }}</p>
          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              :class="cn('rounded-lg border p-3 text-left text-sm transition', !ownBoard ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-primary/50')"
              @click="ownBoard = false"
            >
              <span class="block font-medium">{{ t("events.pub.rent") }}</span>
              <span class="text-xs text-muted-foreground">+ {{ eur(event.boardRentalPrice) }}</span>
            </button>
            <button
              type="button"
              :class="cn('rounded-lg border p-3 text-left text-sm transition', ownBoard ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-primary/50')"
              @click="ownBoard = true"
            >
              <span class="block font-medium">{{ t("events.pub.own") }}</span>
              <span class="text-xs text-muted-foreground">{{ eur(0) }}</span>
            </button>
          </div>
        </div>

        <div v-if="amount > 0" class="space-y-2">
          <p class="text-sm font-medium">{{ t("events.pub.payHow") }}</p>
          <div class="grid grid-cols-2 gap-2">
            <button
              v-for="m in (['online', 'onsite'] as const)"
              :key="m"
              type="button"
              :class="cn('rounded-lg border p-3 text-left text-sm transition', pay === m ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'hover:border-primary/50')"
              @click="pay = m"
            >
              <span class="block font-medium">{{ t(`events.pub.pay.${m}`) }}</span>
              <span class="text-xs text-muted-foreground">{{ t(`events.pub.payHint.${m}`) }}</span>
            </button>
          </div>
        </div>

        <div class="flex items-center justify-between rounded-lg bg-muted px-3 py-2.5">
          <span class="text-sm text-muted-foreground">{{ t("common.total") }}</span>
          <span class="text-lg font-bold tabular-nums">{{ eur(amount) }}</span>
        </div>
        <p class="text-xs text-muted-foreground">{{ t("events.pub.heldNote") }}</p>
        <Button class="w-full" :disabled="!valid" @click="next">
          {{ pay === "online" && amount > 0 ? t("events.pub.toPayment") : t("events.pub.confirm") }}
        </Button>
      </div>

      <!-- step 2: demo payment -->
      <div v-else-if="step === 'pay'" class="space-y-4">
        <div class="flex items-start gap-2 rounded-lg border border-dashed border-brand-sun bg-brand-sun/10 p-3 text-sm">
          <FlaskConical class="mt-0.5 size-4 shrink-0" />
          <div>
            <p class="font-semibold">{{ t("events.pub.demoPay") }}</p>
            <p class="text-xs text-muted-foreground">{{ t("events.pub.demoPayHint") }}</p>
          </div>
        </div>
        <div class="flex items-center justify-between rounded-lg bg-muted px-3 py-2.5">
          <span class="text-sm text-muted-foreground">{{ t("events.pub.toPay") }}</span>
          <span class="text-lg font-bold tabular-nums">{{ eur(amount) }}</span>
        </div>
        <div class="grid gap-2">
          <Button @click="submit('card')"><CreditCard class="size-4" />{{ t("channel.card") }}</Button>
          <Button variant="outline" @click="submit('apple_pay')"><Wallet class="size-4" />Apple Pay</Button>
          <Button variant="outline" @click="submit('google_pay')"><Smartphone class="size-4" />Google Pay</Button>
        </div>
        <Button variant="ghost" size="sm" class="w-full" @click="step = 'form'">{{ t("common.back") }}</Button>
      </div>

      <!-- step 3: confirmation -->
      <div v-else class="space-y-4 text-center">
        <CheckCircle2 class="mx-auto size-12 text-success" />
        <p class="text-sm">{{ t("events.pub.doneText", { title: L(event.title) }) }}</p>
        <div class="rounded-lg bg-muted p-3 text-left text-sm">
          <p><span class="text-muted-foreground">{{ t("events.pub.board") }}:</span> {{ ownBoard ? t("events.pub.own") : t("events.pub.rent") }}</p>
          <p><span class="text-muted-foreground">{{ t("common.amount") }}:</span> {{ eur(doneAmount) }} · {{ pay === "online" && doneAmount > 0 ? t("paid.online") : doneAmount > 0 ? t("events.pub.pay.onsite") : t("events.pub.free") }}</p>
        </div>
        <p class="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><Mail class="size-3.5" />{{ t("events.pub.emailSent", { email: session.client?.email ?? "" }) }}</p>
        <Button class="w-full" @click="open = false">{{ t("common.close") }}</Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
