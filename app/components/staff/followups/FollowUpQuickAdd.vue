<!-- app/components/staff/followups/FollowUpQuickAdd.vue -->
<!-- Quick add of a follow-up task: client (ClientPicker, or fixed by `clientId`), what to do, due
     date (default today) and an optional assignee (default: me). Validates before submitting. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Plus } from "lucide-vue-next"
import type { FollowUp } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { today } from "@/lib/domain/core"
import { FOLLOWUP_TITLE_MAX, createFollowUp, validateFollowUp } from "@/lib/domain/followups"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import ClientPicker from "@/components/shared/ClientPicker.vue"

const props = defineProps<{ clientId?: string; idPrefix?: string }>()
const emit = defineEmits<{ created: [FollowUp] }>()

const dbs = useDb()
const me = useSession()
const run = useRun()
const { t } = useI18n()

const NONE = "__none__"
const pid = computed(() => props.idPrefix ?? "fu")
const assignees = computed(() => dbs.db.staff.filter((s) => s.role !== "instructor"))
const defaultAssignee = (): string => (me.staffUser && me.staffUser.role !== "instructor" ? me.staffUser.id : NONE)

const f = ref({ clientId: props.clientId ?? (null as string | null), title: "", due: today(dbs.db), assignedTo: defaultAssignee() })
watch(
  () => props.clientId,
  (id) => {
    if (id) f.value.clientId = id
  },
)

const input = computed(() => ({
  clientId: props.clientId ?? f.value.clientId ?? "",
  title: f.value.title,
  due: f.value.due,
  assignedTo: f.value.assignedTo === NONE ? null : f.value.assignedTo,
}))
const error = computed(() => {
  if (!me.actor) return t("common.forbidden")
  const v = validateFollowUp(dbs.db, me.actor, input.value)
  return v.ok ? null : t(v.error, v.params)
})
const touched = computed(() => f.value.title.trim() !== "")

function submit(): void {
  if (error.value) return
  const res = run((db, actor) => createFollowUp(db, actor, input.value), "fu.created")
  if (!res) return
  emit("created", res)
  f.value = { clientId: props.clientId ?? null, title: "", due: today(dbs.db), assignedTo: defaultAssignee() }
}
</script>

<template>
  <form class="grid gap-3" @submit.prevent="submit">
    <div v-if="!clientId" class="space-y-1.5">
      <Label>{{ t("fu.client") }} *</Label>
      <ClientPicker v-model="f.clientId" />
    </div>
    <div class="space-y-1.5">
      <Label :for="`${pid}-title`">{{ t("fu.taskTitle") }} *</Label>
      <Input :id="`${pid}-title`" v-model="f.title" :maxlength="FOLLOWUP_TITLE_MAX" :placeholder="t('fu.titlePlaceholder')" />
    </div>
    <div class="grid grid-cols-1 gap-3 min-[400px]:grid-cols-2">
      <div class="space-y-1.5">
        <Label :for="`${pid}-due`">{{ t("fu.due") }} *</Label>
        <Input :id="`${pid}-due`" v-model="f.due" type="date" />
      </div>
      <div class="space-y-1.5">
        <Label>{{ t("fu.assignee") }}</Label>
        <Select v-model="f.assignedTo">
          <SelectTrigger class="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem :value="NONE">{{ t("fu.unassigned") }}</SelectItem>
            <SelectItem v-for="s in assignees" :key="s.id" :value="s.id">{{ s.name }}</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
    <p v-if="error && touched" class="text-sm text-destructive">{{ error }}</p>
    <Button type="submit" :disabled="!!error"><Plus />{{ t("fu.add") }}</Button>
  </form>
</template>
