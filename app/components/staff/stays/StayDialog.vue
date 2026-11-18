<!-- app/components/staff/stays/StayDialog.vue -->
<!-- Add or edit a client's stay (in town from–to, base, accommodation, lessons wanted). Without a
     clientId prop it asks for the client first (ClientPicker). -->
<script setup lang="ts">
import { computed, reactive, watch } from "vue"
import type { BaseId, Stay } from "@/types/domain"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import ClientPicker from "@/components/shared/ClientPicker.vue"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { checkStay, createStay, MAX_LESSONS_WANTED, updateStay } from "@/lib/domain/stays"
import { today } from "@/lib/domain/core"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ clientId?: string | null; stay?: Stay | null; defaultBase?: BaseId | null }>()
const emit = defineEmits<{ saved: [Stay] }>()

const dbs = useDb()
const run = useRun()
const { t, L } = useI18n()

const f = reactive({ clientId: null as string | null, base: "any" as BaseId | "any", from: "", to: "", accommodation: "", lessonsWanted: 3, note: "" })

watch(open, (o) => {
  if (!o) return
  const s = props.stay
  const d = today(dbs.db)
  Object.assign(f, {
    clientId: s?.clientId ?? props.clientId ?? null,
    base: s ? (s.baseId ?? "any") : (props.defaultBase ?? "any"),
    from: s?.from ?? d,
    to: s?.to ?? d,
    accommodation: s?.accommodation ?? "",
    lessonsWanted: s?.lessonsWanted ?? 3,
    note: s?.note ?? "",
  })
})

const input = computed(() => ({
  baseId: f.base === "any" ? null : f.base,
  from: f.from,
  to: f.to,
  accommodation: f.accommodation,
  lessonsWanted: Number(f.lessonsWanted),
  note: f.note,
}))
const check = computed(() => (f.clientId ? checkStay(dbs.db, input.value, f.clientId, props.stay?.id ?? null) : null))
const error = computed(() => (check.value && !check.value.ok ? t(check.value.error, check.value.params) : ""))
const valid = computed(() => !!f.clientId && !!check.value?.ok)

function save(): void {
  if (!valid.value || !f.clientId) return
  const clientId = f.clientId
  const res = props.stay
    ? run((db, actor) => updateStay(db, actor, props.stay!.id, input.value), "common.saved")
    : run((db, actor) => createStay(db, actor, { clientId, ...input.value }), "stays.toast.added")
  if (res) {
    emit("saved", res)
    open.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{{ stay ? t("stays.editStay") : t("stays.addStay") }}</DialogTitle>
        <DialogDescription>{{ t("stays.stayDialogDesc") }}</DialogDescription>
      </DialogHeader>
      <form class="space-y-3" @submit.prevent="save">
        <div v-if="!clientId && !stay" class="space-y-1.5">
          <Label>{{ t("common.client") }} *</Label>
          <ClientPicker v-model="f.clientId" />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <Label for="st-from">{{ t("stays.from") }} *</Label>
            <Input id="st-from" v-model="f.from" type="date" :min="dbs.db.settings.seasonStart" :max="dbs.db.settings.seasonEnd" />
          </div>
          <div class="space-y-1.5">
            <Label for="st-to">{{ t("stays.to") }} *</Label>
            <Input id="st-to" v-model="f.to" type="date" :min="f.from || dbs.db.settings.seasonStart" :max="dbs.db.settings.seasonEnd" />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <Label>{{ t("common.base") }}</Label>
            <Select v-model="f.base">
              <SelectTrigger class="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="any">{{ t("stays.anyBase") }}</SelectItem>
                <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="space-y-1.5">
            <Label for="st-lessons">{{ t("stays.lessonsWanted") }}</Label>
            <Input id="st-lessons" v-model.number="f.lessonsWanted" type="number" inputmode="numeric" min="0" :max="MAX_LESSONS_WANTED" />
          </div>
        </div>
        <div class="space-y-1.5">
          <Label for="st-acc">{{ t("stays.accommodation") }} <span class="font-normal text-muted-foreground">({{ t("common.optional") }})</span></Label>
          <Input id="st-acc" v-model="f.accommodation" :placeholder="t('stays.accommodationPh')" />
        </div>
        <div class="space-y-1.5">
          <Label for="st-note">{{ t("common.notes") }} <span class="font-normal text-muted-foreground">({{ t("common.optional") }})</span></Label>
          <Input id="st-note" v-model="f.note" />
        </div>
        <p v-if="error" class="text-xs text-destructive">{{ error }}</p>
        <DialogFooter>
          <Button type="button" variant="ghost" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!valid">{{ t("common.save") }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
