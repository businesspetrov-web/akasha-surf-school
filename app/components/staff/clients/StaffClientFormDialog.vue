<!-- app/components/staff/clients/StaffClientFormDialog.vue -->
<!-- Create a client (adult or a child sub-profile of a parent) or edit an existing profile. The
     domain validator runs live so the submit stays disabled until the form is valid. -->
<script setup lang="ts">
import { computed, reactive, watch } from "vue"
import type { Client, Lang } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { createClient, updateClient, validateClient, type ClientInput } from "@/lib/domain/clients"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ client?: Client | null; parentId?: string | null }>()
const emit = defineEmits<{ saved: [Client] }>()

const dbs = useDb()
const run = useRun()
const { t } = useI18n()

const form = reactive({ firstName: "", lastName: "", email: "", phone: "", birthDate: "", weight: "", emergencyContact: "", lang: "bg" as Lang })
const editing = computed(() => !!props.client)
const isChild = computed(() => (props.client ? !!props.client.parentId : !!props.parentId))
const parent = computed(() => {
  const id = props.client?.parentId ?? props.parentId
  return id ? dbs.db.clients.find((c) => c.id === id) : undefined
})

watch(open, (o) => {
  if (!o) return
  const c = props.client
  Object.assign(form, {
    firstName: c?.firstName ?? "",
    lastName: c?.lastName ?? parent.value?.lastName ?? "",
    email: c?.email ?? "",
    phone: c?.phone ?? "",
    birthDate: c?.birthDate ?? "",
    weight: c?.weightKg ? String(c.weightKg) : "",
    emergencyContact: c?.emergencyContact ?? "",
    lang: c?.lang ?? parent.value?.lang ?? "bg",
  })
})

const input = computed<ClientInput>(() => ({
  firstName: form.firstName,
  lastName: form.lastName,
  email: form.email,
  phone: form.phone,
  birthDate: form.birthDate,
  weightKg: form.weight.trim() ? Number(form.weight.replace(",", ".")) : null,
  emergencyContact: form.emergencyContact,
  lang: form.lang,
  parentId: isChild.value ? (props.client?.parentId ?? props.parentId ?? null) : null,
}))
const touched = computed(() => !!(form.firstName || form.lastName || form.email || form.phone || form.birthDate))
const validation = computed(() => validateClient(dbs.db, input.value, isChild.value))
const errorText = computed(() => (validation.value.ok ? "" : t(validation.value.error, validation.value.params)))

function submit(): void {
  if (!validation.value.ok) return
  const saved = editing.value
    ? run((db, actor) => updateClient(db, actor, props.client!.id, input.value), "sc.client.saved")
    : run((db) => createClient(db, input.value), "sc.client.created")
  if (saved) {
    open.value = false
    emit("saved", saved)
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-lg">
      <DialogHeader>
        <DialogTitle>{{ editing ? t("sc.client.editTitle") : isChild ? t("sc.client.newChildTitle") : t("sc.client.newTitle") }}</DialogTitle>
        <DialogDescription>
          <template v-if="isChild && parent">{{ t("sc.client.childOf", { name: `${parent.firstName} ${parent.lastName}` }) }}</template>
          <template v-else>{{ t("sc.client.formHint") }}</template>
        </DialogDescription>
      </DialogHeader>
      <form class="grid gap-3 sm:grid-cols-2" @submit.prevent="submit">
        <div class="space-y-1.5">
          <Label for="cf-first">{{ t("sc.client.firstName") }} *</Label>
          <Input id="cf-first" v-model="form.firstName" autocomplete="off" />
        </div>
        <div class="space-y-1.5">
          <Label for="cf-last">{{ t("sc.client.lastName") }} *</Label>
          <Input id="cf-last" v-model="form.lastName" autocomplete="off" />
        </div>
        <template v-if="!isChild">
          <div class="space-y-1.5">
            <Label for="cf-email">{{ t("common.email") }} *</Label>
            <Input id="cf-email" v-model="form.email" type="email" autocomplete="off" />
          </div>
          <div class="space-y-1.5">
            <Label for="cf-phone">{{ t("common.phone") }} *</Label>
            <Input id="cf-phone" v-model="form.phone" type="tel" autocomplete="off" placeholder="+359 …" />
          </div>
        </template>
        <div class="space-y-1.5">
          <Label for="cf-birth">{{ t("sc.client.birthDate") }} *</Label>
          <Input id="cf-birth" v-model="form.birthDate" type="date" />
        </div>
        <div class="space-y-1.5">
          <Label for="cf-weight">{{ t("sc.client.weight") }} <span class="text-muted-foreground">({{ t("common.optional") }})</span></Label>
          <Input id="cf-weight" v-model="form.weight" inputmode="decimal" />
        </div>
        <div class="space-y-1.5 sm:col-span-2">
          <Label for="cf-emerg">{{ t("sc.client.emergency") }} <span class="text-muted-foreground">({{ t("common.optional") }})</span></Label>
          <Input id="cf-emerg" v-model="form.emergencyContact" />
        </div>
        <div class="space-y-1.5">
          <Label>{{ t("sc.client.lang") }}</Label>
          <Select v-model="form.lang">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="bg">Български</SelectItem>
              <SelectItem value="en">English</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p v-if="touched && errorText" class="text-xs font-medium text-destructive sm:col-span-2">{{ errorText }}</p>
        <DialogFooter class="gap-2 sm:col-span-2">
          <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!validation.ok">{{ editing ? t("common.save") : t("sc.client.create") }}</Button>
        </DialogFooter>
      </form>
    </DialogScrollContent>
  </Dialog>
</template>
