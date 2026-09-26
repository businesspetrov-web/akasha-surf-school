<!-- app/components/account/AccountProfile.vue -->
<!-- Edit the profile (updateClient), language, the own season waiver, and "delete my profile"
     (gdprDelete, blocked by an open balance) followed by logout. -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { Save, Trash2 } from "lucide-vue-next"
import type { Lang } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { gdprDelete, updateClient } from "@/lib/domain/clients"
import { balanceOf } from "@/lib/domain/tab"
import { cn } from "@/lib/utils"

const dbs = useDb()
const session = useSession()
const run = useRun()
const router = useRouter()
const { t, eur } = useI18n()

const f = reactive({ firstName: "", lastName: "", email: "", phone: "", birthDate: "", weight: "" as string | number, emergency: "", lang: "bg" as Lang })
const touched = ref(false)
const deleteOpen = ref(false)
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function load(): void {
  const c = session.client
  if (!c) return
  Object.assign(f, {
    firstName: c.firstName,
    lastName: c.lastName,
    email: c.email,
    phone: c.phone,
    birthDate: c.birthDate,
    weight: c.weightKg ?? "",
    emergency: c.emergencyContact,
    lang: c.lang,
  })
}
watch(() => session.client?.id, load, { immediate: true })

const errors = computed(() => {
  const e: Record<string, string> = {}
  if (!f.firstName.trim()) e.firstName = t("client.firstNameRequired")
  if (!f.lastName.trim()) e.lastName = t("client.lastNameRequired")
  if (!EMAIL.test(f.email.trim())) e.email = t("client.emailInvalid")
  if (f.phone.replace(/\D/g, "").length < 8) e.phone = t("client.phoneInvalid")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.birthDate)) e.birthDate = t("client.birthDateRequired")
  if (String(f.weight).trim() && !(Number(f.weight) > 0 && Number(f.weight) < 250)) e.weight = t("client.weightInvalid")
  return e
})
const valid = computed(() => Object.keys(errors.value).length === 0)
const due = computed(() => (session.client ? balanceOf(dbs.db, session.client.id).due : 0))

function save(): void {
  touched.value = true
  const c = session.client
  if (!c || !valid.value) return
  const patch = {
    firstName: f.firstName,
    lastName: f.lastName,
    email: f.email,
    phone: f.phone,
    birthDate: f.birthDate,
    weightKg: String(f.weight).trim() ? Number(f.weight) : null,
    emergencyContact: f.emergency,
    lang: f.lang,
  }
  const res = run((db, actor) => updateClient(db, actor, c.id, patch), "common.saved")
  if (res) session.lang = res.lang
}

function remove(): void {
  const c = session.client
  if (!c) return
  const id = c.id
  const res = run((db, actor) => gdprDelete(db, actor, id), "acct.deleted")
  deleteOpen.value = false
  if (res) {
    session.logout()
    router.push("/")
  }
}
</script>

<template>
  <div v-if="session.client" class="space-y-6">
    <form class="space-y-4 rounded-2xl border bg-card p-4 sm:p-5" novalidate @submit.prevent="save">
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1.5">
          <Label for="pf-first">{{ t("signup.firstName") }} *</Label>
          <Input id="pf-first" v-model="f.firstName" class="h-10" />
          <p v-if="touched && errors.firstName" class="text-xs text-destructive">{{ errors.firstName }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="pf-last">{{ t("signup.lastName") }} *</Label>
          <Input id="pf-last" v-model="f.lastName" class="h-10" />
          <p v-if="touched && errors.lastName" class="text-xs text-destructive">{{ errors.lastName }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="pf-email">{{ t("common.email") }} *</Label>
          <Input id="pf-email" v-model="f.email" type="email" class="h-10" />
          <p v-if="touched && errors.email" class="text-xs text-destructive">{{ errors.email }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="pf-phone">{{ t("common.phone") }} *</Label>
          <Input id="pf-phone" v-model="f.phone" type="tel" class="h-10" />
          <p v-if="touched && errors.phone" class="text-xs text-destructive">{{ errors.phone }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="pf-birth">{{ t("signup.birthDate") }} *</Label>
          <Input id="pf-birth" v-model="f.birthDate" type="date" class="h-10" />
          <p v-if="touched && errors.birthDate" class="text-xs text-destructive">{{ errors.birthDate }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="pf-weight">{{ t("signup.weight") }}</Label>
          <Input id="pf-weight" v-model="f.weight" type="number" min="1" max="249" class="h-10" />
          <p v-if="touched && errors.weight" class="text-xs text-destructive">{{ errors.weight }}</p>
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label for="pf-em">{{ t("signup.emergency") }}</Label>
          <Input id="pf-em" v-model="f.emergency" :placeholder="t('signup.emergencyPh')" class="h-10" />
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label>{{ t("acct.language") }}</Label>
          <div class="inline-flex rounded-lg border p-1" role="group">
            <button
              v-for="l in (['bg', 'en'] as const)"
              :key="l"
              type="button"
              :class="cn('rounded-md px-4 py-1.5 text-sm font-semibold transition', f.lang === l ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')"
              @click="f.lang = l"
            >
              {{ l === "bg" ? "Български" : "English" }}
            </button>
          </div>
        </div>
      </div>
      <Button type="submit" class="h-10" :disabled="touched && !valid"><Save class="size-4" />{{ t("common.save") }}</Button>
    </form>

    <div class="space-y-2">
      <h3 class="text-sm font-bold">{{ t("acct.myWaiver") }}</h3>
      <SiteWaiver :client-id="session.client.id" />
    </div>

    <div class="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 sm:p-5">
      <h3 class="font-bold text-destructive">{{ t("acct.deleteTitle") }}</h3>
      <p class="mt-1 text-sm text-muted-foreground">{{ t("acct.deleteText") }}</p>
      <p v-if="due > 0" class="mt-2 text-sm font-medium">{{ t("acct.deleteDebt", { amount: eur(due) }) }}</p>
      <Button variant="destructive" class="mt-3 h-10" @click="deleteOpen = true"><Trash2 class="size-4" />{{ t("acct.deleteBtn") }}</Button>
    </div>

    <AlertDialog v-model:open="deleteOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("acct.deleteConfirmTitle") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("acct.deleteConfirmText") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="remove">{{ t("acct.deleteBtn") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
