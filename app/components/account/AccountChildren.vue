<!-- app/components/account/AccountChildren.vue -->
<!-- Child sub-profiles (under 18): list, add a child (createClient with parentId), and the child
     waiver signed by the parent. -->
<script setup lang="ts">
import { computed, reactive, ref } from "vue"
import { Baby, CheckCircle2, FileWarning, Plus } from "lucide-vue-next"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { CHILD_AGE, childrenOf, createClient, hasWaiver } from "@/lib/domain/clients"
import { today } from "@/lib/domain/core"
import { ageOn } from "@/lib/time"

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, dateShort } = useI18n()

const kids = computed(() => (session.client ? childrenOf(dbs.db, session.client.id) : []))
const addOpen = ref(false)
const waiverFor = ref<string | null>(null)
const waiverOpen = ref(false)
const f = reactive({ firstName: "", lastName: "", birthDate: "", weight: "" })
const touched = ref(false)

const errors = computed(() => {
  const e: Record<string, string> = {}
  if (!f.firstName.trim()) e.firstName = t("client.firstNameRequired")
  if (!f.lastName.trim()) e.lastName = t("client.lastNameRequired")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.birthDate)) e.birthDate = t("client.birthDateRequired")
  else if (f.birthDate > today(dbs.db)) e.birthDate = t("client.birthDateFuture")
  else if (ageOn(f.birthDate, today(dbs.db)) >= CHILD_AGE) e.birthDate = t("client.childUnder18")
  if (String(f.weight).trim() && !(Number(f.weight) > 0 && Number(f.weight) < 250)) e.weight = t("client.weightInvalid")
  return e
})
const valid = computed(() => Object.keys(errors.value).length === 0)

function openAdd(): void {
  Object.assign(f, { firstName: "", lastName: session.client?.lastName ?? "", birthDate: "", weight: "" })
  touched.value = false
  addOpen.value = true
}
function add(): void {
  touched.value = true
  const parent = session.client
  if (!valid.value || !parent) return
  const input = {
    firstName: f.firstName,
    lastName: f.lastName,
    email: "",
    phone: "",
    birthDate: f.birthDate,
    weightKg: String(f.weight).trim() ? Number(f.weight) : null,
    lang: parent.lang,
    parentId: parent.id,
  }
  const res = run((db) => createClient(db, input), "acct.childAdded")
  if (res) {
    addOpen.value = false
    waiverFor.value = res.id
    waiverOpen.value = true
  }
}
function openWaiver(id: string): void {
  waiverFor.value = id
  waiverOpen.value = true
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="text-sm text-muted-foreground">{{ t("acct.childrenIntro") }}</p>
      <Button class="h-10" @click="openAdd"><Plus class="size-4" />{{ t("acct.addChild") }}</Button>
    </div>

    <EmptyState v-if="kids.length === 0" :icon="Baby" :title="t('acct.noChildren')" />
    <article v-for="k in kids" :key="k.id" class="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
      <span class="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-sun/40 text-sm font-bold text-brand-indigo">{{ k.firstName[0] }}{{ k.lastName[0] }}</span>
      <div class="min-w-0 flex-1">
        <p class="font-bold">{{ k.firstName }} {{ k.lastName }}</p>
        <p class="text-xs text-muted-foreground">{{ t("acct.childAge", { age: ageOn(k.birthDate, today(dbs.db)), born: dateShort(k.birthDate) }) }}</p>
      </div>
      <span v-if="hasWaiver(dbs.db, k.id)" class="inline-flex items-center gap-1 text-xs font-medium text-success"><CheckCircle2 class="size-4" />{{ t("acct.waiverOk") }}</span>
      <Button v-else size="sm" variant="outline" class="h-9 border-warning/60" @click="openWaiver(k.id)">
        <FileWarning class="size-4 text-warning" />{{ t("acct.signChildWaiver") }}
      </Button>
    </article>

    <Dialog v-model:open="addOpen">
      <DialogScrollContent class="max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t("acct.addChild") }}</DialogTitle>
          <DialogDescription>{{ t("acct.addChildText") }}</DialogDescription>
        </DialogHeader>
        <form class="space-y-3" novalidate @submit.prevent="add">
          <div class="space-y-1.5">
            <Label for="ch-first">{{ t("signup.firstName") }} *</Label>
            <Input id="ch-first" v-model="f.firstName" class="h-10" />
            <p v-if="touched && errors.firstName" class="text-xs text-destructive">{{ errors.firstName }}</p>
          </div>
          <div class="space-y-1.5">
            <Label for="ch-last">{{ t("signup.lastName") }} *</Label>
            <Input id="ch-last" v-model="f.lastName" class="h-10" />
            <p v-if="touched && errors.lastName" class="text-xs text-destructive">{{ errors.lastName }}</p>
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <Label for="ch-birth">{{ t("signup.birthDate") }} *</Label>
              <Input id="ch-birth" v-model="f.birthDate" type="date" class="h-10" />
            </div>
            <div class="space-y-1.5">
              <Label for="ch-weight">{{ t("signup.weight") }}</Label>
              <Input id="ch-weight" v-model="f.weight" type="number" min="1" max="249" class="h-10" />
            </div>
          </div>
          <p v-if="touched && errors.birthDate" class="text-xs text-destructive">{{ errors.birthDate }}</p>
          <p v-if="touched && errors.weight" class="text-xs text-destructive">{{ errors.weight }}</p>
          <DialogFooter class="gap-2 pt-2">
            <Button type="button" variant="outline" @click="addOpen = false">{{ t("common.cancel") }}</Button>
            <Button type="submit" :disabled="touched && !valid">{{ t("common.add") }}</Button>
          </DialogFooter>
        </form>
      </DialogScrollContent>
    </Dialog>

    <Dialog v-model:open="waiverOpen">
      <DialogScrollContent class="max-w-lg">
        <DialogHeader>
          <DialogTitle>{{ t("wv.childTitle") }}</DialogTitle>
          <DialogDescription>{{ t("acct.childWaiverText") }}</DialogDescription>
        </DialogHeader>
        <SiteWaiver v-if="waiverFor" :client-id="waiverFor" @signed="waiverOpen = false" />
      </DialogScrollContent>
    </Dialog>
  </div>
</template>
