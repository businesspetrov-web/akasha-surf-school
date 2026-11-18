<!-- app/components/staff/registrations/RegistrationSheet.vue -->
<!-- One registration: everything the visitor filled in, the drawn signature, and the review actions
     — approve into a new profile, link to an existing profile (suggested matches by e-mail / phone /
     name, or any client via ClientPicker), or reject with a note. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Baby, Check, Link2, UserCheck, UserPlus, X } from "lucide-vue-next"
import type { Registration } from "@/types/domain"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import ClientPicker from "@/components/shared/ClientPicker.vue"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { approveRegistration, linkRegistration, rejectRegistration, suggestMatches } from "@/lib/domain/registrations"
import { ageOn } from "@/lib/time"
import { today } from "@/lib/domain/core"
import { cn } from "@/lib/utils"
import RegistrationStatus from "./RegistrationStatus.vue"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ registrationId: string | null }>()

const dbs = useDb()
const run = useRun()
const { t, L, dateShort, stampShort } = useI18n()

const reg = computed<Registration | undefined>(() => dbs.db.registrations.find((r) => r.id === props.registrationId))
const matches = computed(() => (reg.value ? suggestMatches(dbs.db, reg.value) : []))
const emailTaken = computed(() => matches.value.some((m) => m.reasons.includes("email")))
const mode = ref<"none" | "link" | "reject">("none")
const linkTo = ref<string | null>(null)
const note = ref("")
watch(() => [props.registrationId, open.value], () => {
  mode.value = "none"
  note.value = ""
  linkTo.value = matches.value[0]?.client.id ?? null
})

const sportsText = computed(() => reg.value?.sports.map((id) => L(dbs.db.sports.find((s) => s.id === id)?.name)).join(", ") ?? "")
const baseText = computed(() => (reg.value?.baseId ? L(dbs.db.bases.find((b) => b.id === reg.value!.baseId)?.name) : t("reg.baseAny")))
const reviewer = computed(() => dbs.db.staff.find((s) => s.id === reg.value?.reviewedBy)?.name ?? reg.value?.reviewedBy ?? "")
const age = (d: string): number => ageOn(d, today(dbs.db))

function approve(): void {
  if (!reg.value) return
  run((db, actor) => approveRegistration(db, actor, reg.value!.id), "reg.toast.approved")
}
function link(): void {
  if (!reg.value || !linkTo.value) return
  const id = linkTo.value
  if (run((db, actor) => linkRegistration(db, actor, reg.value!.id, id), "reg.toast.linked")) mode.value = "none"
}
function reject(): void {
  if (!reg.value || !note.value.trim()) return
  if (run((db, actor) => rejectRegistration(db, actor, reg.value!.id, note.value), "reg.toast.rejected")) mode.value = "none"
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent class="w-full overflow-y-auto sm:max-w-lg">
      <template v-if="reg">
        <SheetHeader class="space-y-1 p-0 pr-8">
          <div class="flex flex-wrap items-center gap-2">
            <SheetTitle class="text-lg">{{ reg.firstName }} {{ reg.lastName }}</SheetTitle>
            <RegistrationStatus :status="reg.status" />
          </div>
          <SheetDescription>{{ t("reg.submittedAt", { at: stampShort(reg.createdAt) }) }} · {{ reg.lang.toUpperCase() }}</SheetDescription>
        </SheetHeader>

        <div class="mt-5 space-y-5 text-sm">
          <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            <dt class="text-muted-foreground">{{ t("common.phone") }}</dt>
            <dd class="break-all font-medium"><a :href="`tel:${reg.phone.replace(/\s/g, '')}`" class="text-primary hover:underline">{{ reg.phone }}</a></dd>
            <dt class="text-muted-foreground">{{ t("common.email") }}</dt>
            <dd class="break-all font-medium">{{ reg.email }}</dd>
            <dt class="text-muted-foreground">{{ t("signup.birthDate") }}</dt>
            <dd class="font-medium">{{ dateShort(reg.birthDate) }} ({{ t("reg.years", { n: age(reg.birthDate) }) }})</dd>
            <dt class="text-muted-foreground">{{ t("common.base") }}</dt>
            <dd class="font-medium">{{ baseText }}</dd>
            <dt class="text-muted-foreground">{{ t("reg.stay") }}</dt>
            <dd class="font-medium">{{ reg.stayFrom ? `${dateShort(reg.stayFrom)} – ${dateShort(reg.stayTo ?? "")}` : t("reg.noStay") }}</dd>
            <dt class="text-muted-foreground">{{ t("reg.sports") }}</dt>
            <dd class="font-medium">{{ sportsText }}</dd>
            <dt class="text-muted-foreground">{{ t("common.level") }}</dt>
            <dd class="font-medium">{{ t(`level.${reg.level}`) }}</dd>
            <dt class="text-muted-foreground">{{ t("reg.lessonsWanted") }}</dt>
            <dd class="font-medium">{{ reg.lessonsWanted }}</dd>
          </dl>

          <div v-if="reg.notes" class="rounded-lg bg-muted/50 p-3">
            <p class="text-xs font-semibold text-muted-foreground">{{ t("common.notes") }}</p>
            <p class="mt-1 whitespace-pre-line">{{ reg.notes }}</p>
          </div>

          <div v-if="reg.children.length">
            <p class="mb-2 flex items-center gap-1.5 font-semibold"><Baby class="size-4 text-primary" />{{ t("reg.secChildren") }}</p>
            <ul class="divide-y rounded-lg border">
              <li v-for="(c, i) in reg.children" :key="i" class="flex justify-between gap-2 px-3 py-2">
                <span>{{ c.firstName }} {{ c.lastName }}</span>
                <span class="text-muted-foreground">{{ dateShort(c.birthDate) }} · {{ t("reg.years", { n: age(c.birthDate) }) }}</span>
              </li>
            </ul>
          </div>

          <div>
            <p class="mb-2 font-semibold">{{ t("reg.signature") }}</p>
            <div class="rounded-lg border bg-white p-2">
              <img :src="reg.signature" :alt="t('reg.signatureAlt', { name: `${reg.firstName} ${reg.lastName}` })" class="mx-auto block aspect-[8/3] w-full max-w-sm object-contain" />
            </div>
            <p class="mt-1 text-xs text-muted-foreground">{{ reg.waiverAccepted ? t("reg.waiverAccepted", { season: dbs.db.settings.season }) : "—" }}</p>
          </div>

          <!-- Reviewed -->
          <div v-if="reg.status !== 'pending'" class="space-y-2 rounded-lg border p-3">
            <p class="text-xs text-muted-foreground">{{ t("reg.reviewedBy", { who: reviewer, at: reg.reviewedAt ? stampShort(reg.reviewedAt) : "" }) }}</p>
            <p v-if="reg.reviewNote" class="whitespace-pre-line">{{ reg.reviewNote }}</p>
            <Button v-if="reg.clientId" size="sm" variant="outline" as-child>
              <NuxtLink :to="`/staff/clients/${reg.clientId}`"><UserCheck class="size-4" />{{ t("reg.openProfile") }}</NuxtLink>
            </Button>
          </div>

          <!-- Review actions -->
          <div v-else class="space-y-3 border-t pt-4">
            <div v-if="matches.length" class="rounded-lg border border-warning/40 bg-warning/10 p-3">
              <p class="text-xs font-semibold text-warning-foreground">{{ t("reg.matchesTitle") }}</p>
              <ul class="mt-2 space-y-1.5">
                <li v-for="m in matches" :key="m.client.id">
                  <button
                    type="button"
                    :class="cn('w-full rounded-md border bg-card px-2.5 py-1.5 text-left hover:bg-accent', linkTo === m.client.id && mode === 'link' && 'border-primary ring-1 ring-primary')"
                    @click="mode = 'link'; linkTo = m.client.id"
                  >
                    <span class="text-sm font-medium">{{ m.client.firstName }} {{ m.client.lastName }}</span>
                    <span class="block text-xs text-muted-foreground">{{ m.reasons.map((r) => t(`reg.match.${r}`)).join(" · ") }} — {{ m.client.email }}</span>
                  </button>
                </li>
              </ul>
            </div>

            <div v-if="mode === 'none'" class="grid gap-2 sm:grid-cols-3">
              <Button :disabled="emailTaken" :title="emailTaken ? t('reg.err.emailTaken') : ''" @click="approve"><UserPlus class="size-4" />{{ t("reg.approve") }}</Button>
              <Button variant="outline" @click="mode = 'link'"><Link2 class="size-4" />{{ t("reg.link") }}</Button>
              <Button variant="outline" class="text-destructive hover:text-destructive" @click="mode = 'reject'"><X class="size-4" />{{ t("reg.reject") }}</Button>
            </div>
            <p v-if="mode === 'none'" class="text-xs text-muted-foreground">{{ emailTaken ? t("reg.err.emailTaken") : t("reg.approveHint") }}</p>

            <div v-if="mode === 'link'" class="space-y-2 rounded-lg border p-3">
              <Label>{{ t("reg.linkTo") }}</Label>
              <ClientPicker v-model="linkTo" :include-children="false" />
              <p class="text-xs text-muted-foreground">{{ t("reg.linkHint") }}</p>
              <div class="flex justify-end gap-2">
                <Button variant="ghost" size="sm" @click="mode = 'none'">{{ t("common.cancel") }}</Button>
                <Button size="sm" :disabled="!linkTo" @click="link"><Check class="size-4" />{{ t("reg.linkConfirm") }}</Button>
              </div>
            </div>

            <div v-if="mode === 'reject'" class="space-y-2 rounded-lg border p-3">
              <Label for="rg-reject">{{ t("reg.rejectNote") }} *</Label>
              <Textarea id="rg-reject" v-model="note" rows="3" :placeholder="t('reg.rejectNotePh')" />
              <div class="flex justify-end gap-2">
                <Button variant="ghost" size="sm" @click="mode = 'none'">{{ t("common.cancel") }}</Button>
                <Button size="sm" variant="destructive" :disabled="!note.trim()" @click="reject">{{ t("reg.rejectConfirm") }}</Button>
              </div>
            </div>
          </div>
        </div>
      </template>
    </SheetContent>
  </Sheet>
</template>
