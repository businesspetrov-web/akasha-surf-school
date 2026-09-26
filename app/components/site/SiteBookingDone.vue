<!-- app/components/site/SiteBookingDone.vue -->
<!-- Final wizard screen: booking code, the key details and the confirmation e-mail as sent. -->
<script setup lang="ts">
import { computed } from "vue"
import { CalendarCheck, Clock3, Mail, MapPin, Plus, User } from "lucide-vue-next"
import type { Booking } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"

const props = defineProps<{ booking: Booking }>()
defineEmits<{ (e: "again"): void }>()
const dbs = useDb()
const { t, L, day } = useI18n()

const b = computed(() => props.booking)
const sport = computed(() => dbs.db.sports.find((s) => s.id === b.value.sportId))
const base = computed(() => dbs.db.bases.find((x) => x.id === b.value.baseId))
const client = computed(() => dbs.db.clients.find((c) => c.id === b.value.clientId))
const awaiting = computed(() => b.value.instructorChosen && !b.value.instructorConfirmed)
</script>

<template>
  <div class="space-y-6">
    <div class="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-teal to-brand-indigo px-5 py-7 text-center text-white shadow-md">
      <div class="mx-auto flex size-14 items-center justify-center rounded-full bg-white/15 ring-4 ring-white/10">
        <CalendarCheck class="size-7 text-brand-sun" />
      </div>
      <h2 class="mt-4 text-2xl font-extrabold tracking-tight">{{ b.kind === "lesson" ? t("wiz.doneTitle") : t("wiz.doneTitleRental") }}</h2>
      <p class="mt-1 text-sm text-white/80">{{ t("wiz.doneSub", { email: client?.email ?? "" }) }}</p>
      <p class="mt-4 inline-block rounded-lg bg-white/15 px-4 py-2 font-mono text-2xl font-bold tracking-widest">{{ b.code }}</p>
      <div class="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm">
        <span class="inline-flex items-center gap-1.5"><AppIcon :name="sport?.icon ?? 'Waves'" class="size-4" />{{ L(sport?.name) }}</span>
        <span class="inline-flex items-center gap-1.5"><Clock3 class="size-4" />{{ day(b.date) }} · {{ b.start }}</span>
        <span class="inline-flex items-center gap-1.5"><MapPin class="size-4" />{{ L(base?.name) }}</span>
      </div>
    </div>

    <p v-if="awaiting" class="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm">{{ t("wiz.instructorPending") }}</p>

    <div class="grid gap-2 sm:grid-cols-2">
      <Button as-child class="h-11 text-base font-semibold">
        <NuxtLink to="/account"><User class="size-4" />{{ t("wiz.toAccount") }}</NuxtLink>
      </Button>
      <Button variant="outline" class="h-11 text-base" @click="$emit('again')"><Plus class="size-4" />{{ t("wiz.addAnother") }}</Button>
    </div>

    <div class="space-y-2">
      <p class="flex items-center gap-2 text-sm font-semibold"><Mail class="size-4 text-primary" />{{ t("wiz.emailPreview") }}</p>
      <SiteEmailPreview :booking="b" />
    </div>
  </div>
</template>
