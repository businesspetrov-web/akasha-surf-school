<!-- app/components/site/SiteSignupForm.vue -->
<!-- Quick sign-up inside the booking wizard: creates the client profile (createClient) and logs
     the visitor in as that client. Name, e-mail, phone and birth date are required. -->
<script setup lang="ts">
import { computed, reactive, ref } from "vue"
import { toast } from "vue-sonner"
import { UserPlus } from "lucide-vue-next"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { createClient, CHILD_AGE } from "@/lib/domain/clients"
import { today } from "@/lib/domain/core"
import { ageOn } from "@/lib/time"

const emit = defineEmits<{ (e: "created", id: string): void }>()
const props = defineProps<{ loginNext?: string }>()

const dbs = useDb()
const session = useSession()
const { t } = useI18n()

const f = reactive({ firstName: "", lastName: "", email: "", phone: "", birthDate: "", weight: "", emergency: "" })
const touched = ref(false)
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const errors = computed(() => {
  const e: Record<string, string> = {}
  if (!f.firstName.trim()) e.firstName = t("client.firstNameRequired")
  if (!f.lastName.trim()) e.lastName = t("client.lastNameRequired")
  if (!EMAIL.test(f.email.trim())) e.email = t("client.emailInvalid")
  if (f.phone.replace(/\D/g, "").length < 8) e.phone = t("client.phoneInvalid")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.birthDate)) e.birthDate = t("client.birthDateRequired")
  else if (f.birthDate > today(dbs.db)) e.birthDate = t("client.birthDateFuture")
  else if (ageOn(f.birthDate, today(dbs.db)) < CHILD_AGE) e.birthDate = t("client.adultOnly")
  if (String(f.weight).trim() && !(Number(f.weight) > 0 && Number(f.weight) < 250)) e.weight = t("client.weightInvalid")
  return e
})
const valid = computed(() => Object.keys(errors.value).length === 0)

function submit(): void {
  touched.value = true
  if (!valid.value) return
  // Not logged in yet, so there is no actor for useRun(); createClient is actor-free by design.
  const res = createClient(dbs.db, {
    firstName: f.firstName,
    lastName: f.lastName,
    email: f.email,
    phone: f.phone,
    birthDate: f.birthDate,
    weightKg: String(f.weight).trim() ? Number(f.weight) : null,
    emergencyContact: f.emergency,
    lang: session.lang,
  })
  if (!res.ok) {
    toast.error(t(res.error, res.params))
    return
  }
  session.loginClient(res.value.id)
  toast.success(t("signup.welcome", { name: res.value.firstName }))
  emit("created", res.value.id)
}
</script>

<template>
  <form class="space-y-4" novalidate @submit.prevent="submit">
    <div class="grid gap-3 sm:grid-cols-2">
      <div class="space-y-1.5">
        <Label for="su-first">{{ t("signup.firstName") }} *</Label>
        <Input id="su-first" v-model="f.firstName" autocomplete="given-name" class="h-11" />
        <p v-if="touched && errors.firstName" class="text-xs text-destructive">{{ errors.firstName }}</p>
      </div>
      <div class="space-y-1.5">
        <Label for="su-last">{{ t("signup.lastName") }} *</Label>
        <Input id="su-last" v-model="f.lastName" autocomplete="family-name" class="h-11" />
        <p v-if="touched && errors.lastName" class="text-xs text-destructive">{{ errors.lastName }}</p>
      </div>
      <div class="space-y-1.5">
        <Label for="su-email">{{ t("common.email") }} *</Label>
        <Input id="su-email" v-model="f.email" type="email" autocomplete="email" class="h-11" />
        <p v-if="touched && errors.email" class="text-xs text-destructive">{{ errors.email }}</p>
      </div>
      <div class="space-y-1.5">
        <Label for="su-phone">{{ t("common.phone") }} *</Label>
        <Input id="su-phone" v-model="f.phone" type="tel" autocomplete="tel" placeholder="+359 …" class="h-11" />
        <p v-if="touched && errors.phone" class="text-xs text-destructive">{{ errors.phone }}</p>
      </div>
      <div class="space-y-1.5">
        <Label for="su-birth">{{ t("signup.birthDate") }} *</Label>
        <Input id="su-birth" v-model="f.birthDate" type="date" autocomplete="bday" class="h-11" />
        <p v-if="touched && errors.birthDate" class="text-xs text-destructive">{{ errors.birthDate }}</p>
      </div>
      <div class="space-y-1.5">
        <Label for="su-weight">{{ t("signup.weight") }} <span class="font-normal text-muted-foreground">({{ t("common.optional") }})</span></Label>
        <Input id="su-weight" v-model="f.weight" type="number" inputmode="numeric" min="1" max="249" class="h-11" />
        <p v-if="touched && errors.weight" class="text-xs text-destructive">{{ errors.weight }}</p>
      </div>
      <div class="space-y-1.5 sm:col-span-2">
        <Label for="su-emergency">{{ t("signup.emergency") }} <span class="font-normal text-muted-foreground">({{ t("common.optional") }})</span></Label>
        <Input id="su-emergency" v-model="f.emergency" :placeholder="t('signup.emergencyPh')" class="h-11" />
      </div>
    </div>
    <p class="text-xs text-muted-foreground">{{ t("signup.kidsHint") }}</p>
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <NuxtLink :to="{ path: '/login', query: props.loginNext ? { next: props.loginNext } : {} }" class="text-sm font-medium text-primary hover:underline">
        {{ t("signup.haveAccount") }}
      </NuxtLink>
      <Button type="submit" class="h-11 text-base font-semibold" :disabled="touched && !valid">
        <UserPlus class="size-4" />{{ t("signup.submit") }}
      </Button>
    </div>
  </form>
</template>
