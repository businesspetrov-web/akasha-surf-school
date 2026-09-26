<!-- app/components/staff/settings/InstructorSettings.vue -->
<!-- Instructors: sports, bases, active switch; add / edit in a dialog. An inactive instructor is no
     longer offered for new lessons (existing ones stay). -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Pencil, Plus } from "lucide-vue-next"
import type { BaseId, Instructor, SportId } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { addInstructor, updateInstructor } from "@/lib/domain/settings"
import { cn } from "@/lib/utils"

const dbs = useDb()
const run = useRun()
const { t, L } = useI18n()

const open = ref(false)
const editing = ref<Instructor | null>(null)
const f = ref({ name: "", phone: "", baseIds: [] as BaseId[], sports: [] as SportId[] })

const lessonSports = computed(() => dbs.db.sports.filter((s) => s.lesson))
const list = computed(() => [...dbs.db.instructors].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)))
const valid = computed(() => f.value.name.trim().length > 0 && f.value.baseIds.length > 0 && f.value.sports.length > 0)

function openNew(): void {
  editing.value = null
  f.value = { name: "", phone: "", baseIds: [], sports: [] }
  open.value = true
}
function openEdit(i: Instructor): void {
  editing.value = i
  f.value = { name: i.name, phone: i.phone, baseIds: [...i.baseIds], sports: [...i.sports] }
  open.value = true
}
function toggle<T>(arr: T[], v: T): T[] {
  return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]
}
function save(): void {
  if (!valid.value) return
  const input = { ...f.value }
  const res = editing.value
    ? run((db, actor) => updateInstructor(db, actor, editing.value!.id, input), "common.saved")
    : run((db, actor) => addInstructor(db, actor, input), "settings.instructorAdded")
  if (res) open.value = false
}
function setActive(i: Instructor, v: boolean): void {
  run((db, actor) => updateInstructor(db, actor, i.id, { active: v }), v ? "settings.instructorActivated" : "settings.instructorDeactivated")
}
function sportName(id: SportId): string {
  return L(dbs.db.sports.find((s) => s.id === id)?.name)
}
function baseName(id: BaseId): string {
  return L(dbs.db.bases.find((b) => b.id === id)?.name).split(" ")[0] ?? id
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm text-muted-foreground">{{ t("settings.instructorsHelp") }}</p>
      <Button size="sm" @click="openNew"><Plus class="size-4" />{{ t("settings.addInstructor") }}</Button>
    </div>
    <Card class="divide-y p-0">
      <div v-for="i in list" :key="i.id" :class="cn('flex flex-wrap items-center gap-3 p-4', !i.active && 'opacity-60')">
        <span class="size-3 shrink-0 rounded-full" :style="{ background: i.color }" />
        <div class="min-w-0 flex-1">
          <p class="font-medium">{{ i.name }} <span v-if="i.phone" class="text-xs font-normal text-muted-foreground">· {{ i.phone }}</span></p>
          <div class="mt-1 flex flex-wrap gap-1">
            <span v-for="b in i.baseIds" :key="b" class="rounded bg-brand-indigo/10 px-1.5 py-0.5 text-[11px] font-medium text-brand-indigo dark:text-foreground">{{ baseName(b) }}</span>
            <span v-for="s in i.sports" :key="s" class="rounded bg-muted px-1.5 py-0.5 text-[11px]">{{ sportName(s) }}</span>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-xs text-muted-foreground">{{ i.active ? t("settings.active") : t("settings.inactive") }}</span>
          <Switch :model-value="i.active" :aria-label="t('settings.active')" @update:model-value="(v: boolean) => setActive(i, v)" />
          <Button size="icon-sm" variant="ghost" :aria-label="t('common.edit')" @click="openEdit(i)"><Pencil class="size-3.5" /></Button>
        </div>
      </div>
    </Card>

    <Dialog v-model:open="open">
      <DialogContent class="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{{ editing ? t("settings.editInstructor") : t("settings.addInstructor") }}</DialogTitle>
          <DialogDescription>{{ t("settings.instructorDialogHelp") }}</DialogDescription>
        </DialogHeader>
        <form class="grid gap-4" @submit.prevent="save">
          <div class="grid gap-3 sm:grid-cols-2">
            <div class="space-y-1.5">
              <Label for="ins-name">{{ t("common.name") }} *</Label>
              <Input id="ins-name" v-model="f.name" maxlength="60" />
            </div>
            <div class="space-y-1.5">
              <Label for="ins-phone">{{ t("common.phone") }}</Label>
              <Input id="ins-phone" v-model="f.phone" type="tel" maxlength="20" />
            </div>
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("settings.bases") }} *</Label>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="b in dbs.db.bases"
                :key="b.id"
                type="button"
                :class="cn('rounded-full border px-3 py-1 text-xs font-medium', f.baseIds.includes(b.id) ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground')"
                @click="f.baseIds = toggle(f.baseIds, b.id)"
              >
                {{ L(b.name) }}
              </button>
            </div>
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("settings.sports") }} *</Label>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="s in lessonSports"
                :key="s.id"
                type="button"
                :class="cn('rounded-full border px-3 py-1 text-xs font-medium', f.sports.includes(s.id) ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground')"
                @click="f.sports = toggle(f.sports, s.id)"
              >
                {{ L(s.name) }}
              </button>
            </div>
          </div>
          <DialogFooter class="gap-2">
            <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
            <Button type="submit" :disabled="!valid">{{ t("common.save") }}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </div>
</template>
