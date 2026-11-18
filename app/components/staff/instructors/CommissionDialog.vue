<!-- app/components/staff/instructors/CommissionDialog.vue -->
<!-- Commission % per lesson type for one instructor (0–100). Unset = the 30 / 25 default. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import type { Instructor } from "@/types/domain"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { commissionOf, setCommission } from "@/lib/domain/instructors"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ instructor: Instructor | null }>()
const run = useRun()
const { t } = useI18n()

const individual = ref<number | string>(30)
const group = ref<number | string>(25)
watch(open, (v) => {
  if (v && props.instructor) {
    const c = commissionOf(props.instructor)
    individual.value = c.individual
    group.value = c.group
  }
})
const inRange = (v: number | string) => v !== "" && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100
const valid = computed(() => !!props.instructor && inRange(individual.value) && inRange(group.value))

function save(): void {
  const ins = props.instructor
  if (!ins || !valid.value) return
  const value = { individual: Number(individual.value), group: Number(group.value) }
  if (run((db, actor) => setCommission(db, actor, ins.id, value), "ins.commissionSaved")) open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="sm:max-w-sm">
      <DialogHeader>
        <DialogTitle>{{ t("ins.commissionTitle") }}</DialogTitle>
        <DialogDescription>{{ instructor?.name }} · {{ t("ins.commissionHelp") }}</DialogDescription>
      </DialogHeader>
      <form class="grid gap-4" @submit.prevent="save">
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <Label for="com-ind">{{ t("type.individual") }} (%)</Label>
            <Input id="com-ind" v-model="individual" type="number" min="0" max="100" step="0.5" inputmode="decimal" />
          </div>
          <div class="space-y-1.5">
            <Label for="com-grp">{{ t("type.group") }} (%)</Label>
            <Input id="com-grp" v-model="group" type="number" min="0" max="100" step="0.5" inputmode="decimal" />
          </div>
        </div>
        <p v-if="!valid" class="text-xs text-destructive">{{ t("ins.commissionRange") }}</p>
        <DialogFooter class="gap-2">
          <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!valid">{{ t("common.save") }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
