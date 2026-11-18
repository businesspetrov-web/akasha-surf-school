<!-- app/components/staff/stays/ClientStaysCard.vue -->
<!-- A client's stays (trip dates) and lesson-availability days, for the client profile: list, add,
     edit, delete stays; add / change / remove availability days inside a stay. No availability days
     in a stay = the client is treated as available every day of it. -->
<script setup lang="ts">
import { computed, reactive, ref, watchEffect } from "vue"
import { CalendarDays, Pencil, Plane, Plus, Trash2, X } from "lucide-vue-next"
import type { LessonAvailability, Stay } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { deleteStay, lessonsBookedInStay, removeAvailability, setAvailability, staysOf } from "@/lib/domain/stays"
import { today } from "@/lib/domain/core"
import { cn } from "@/lib/utils"
import StayDialog from "./StayDialog.vue"

const props = defineProps<{ clientId: string }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, dateShort, day } = useI18n()

type Part = LessonAvailability["part"]
const PARTS: Part[] = ["morning", "afternoon", "all"]
const canEdit = computed(() => session.role === "manager" || session.role === "reception")
const now = computed(() => today(dbs.db))

const stays = computed(() =>
  staysOf(dbs.db, props.clientId).map((s) => ({
    s,
    booked: lessonsBookedInStay(dbs.db, s),
    days: dbs.db.availability.filter((a) => a.clientId === props.clientId && a.date >= s.from && a.date <= s.to).sort((a, b) => a.date.localeCompare(b.date)),
    state: s.to < now.value ? "past" : s.from > now.value ? "future" : "now",
  })),
)

const dialogOpen = ref(false)
const editing = ref<Stay | null>(null)
const toDelete = ref<Stay | null>(null)
// One "add day" draft per stay.
const draft = reactive<Record<string, { date: string; part: Part }>>({})
watchEffect(() => {
  for (const { s } of stays.value) {
    if (!draft[s.id]) draft[s.id] = { date: now.value >= s.from && now.value <= s.to ? now.value : s.from > now.value ? s.from : s.to, part: "all" }
  }
})
const draftOf = (s: Stay): { date: string; part: Part } => draft[s.id] ?? { date: s.from, part: "all" }

function add(): void {
  editing.value = null
  dialogOpen.value = true
}
function edit(s: Stay): void {
  editing.value = s
  dialogOpen.value = true
}
function confirmDelete(): void {
  const s = toDelete.value
  if (s) run((db, actor) => deleteStay(db, actor, s.id), "stays.toast.deleted")
  toDelete.value = null
}
function addDay(s: Stay): void {
  const d = draftOf(s)
  run((db, actor) => setAvailability(db, actor, { clientId: props.clientId, date: d.date, part: d.part }), "stays.toast.daySaved")
}
function removeDay(id: string): void {
  run((db, actor) => removeAvailability(db, actor, id))
}
const baseName = (s: Stay): string => (s.baseId ? L(dbs.db.bases.find((b) => b.id === s.baseId)?.name) : t("stays.anyBase"))
</script>

<template>
  <Card class="gap-3 p-4 sm:p-5">
    <div class="flex items-center justify-between gap-2">
      <h3 class="flex items-center gap-2 font-semibold"><Plane class="size-4 text-primary" />{{ t("stays.cardTitle") }}</h3>
      <Button v-if="canEdit" size="sm" variant="outline" @click="add"><Plus class="size-4" />{{ t("stays.addStay") }}</Button>
    </div>

    <p v-if="stays.length === 0" class="text-sm text-muted-foreground">{{ t("stays.noStays") }}</p>

    <div v-for="x in stays" :key="x.s.id" :class="cn('rounded-lg border p-3', x.state === 'now' && 'border-primary/50 bg-primary/5', x.state === 'past' && 'opacity-70')">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <CalendarDays class="size-4 text-primary" />{{ dateShort(x.s.from) }} – {{ dateShort(x.s.to) }}
            <span class="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">{{ t(`stays.state.${x.state}`) }}</span>
          </p>
          <p class="mt-0.5 text-xs text-muted-foreground">{{ baseName(x.s) }}<template v-if="x.s.accommodation"> · {{ x.s.accommodation }}</template></p>
          <p class="mt-1 text-xs">{{ t("stays.lessonsProgress", { booked: x.booked, wanted: x.s.lessonsWanted }) }}</p>
          <p v-if="x.s.note" class="mt-1 text-xs text-muted-foreground">{{ x.s.note }}</p>
        </div>
        <div v-if="canEdit" class="flex shrink-0 gap-1">
          <button type="button" class="rounded p-1.5 text-muted-foreground hover:text-foreground" :aria-label="t('common.edit')" @click="edit(x.s)"><Pencil class="size-4" /></button>
          <button type="button" class="rounded p-1.5 text-muted-foreground hover:text-destructive" :aria-label="t('common.delete')" @click="toDelete = x.s"><Trash2 class="size-4" /></button>
        </div>
      </div>

      <div class="mt-3 border-t pt-2">
        <p class="text-xs font-medium text-muted-foreground">{{ t("stays.availDays") }}</p>
        <p v-if="x.days.length === 0" class="mt-1 text-xs text-muted-foreground">{{ t("stays.availAllDays") }}</p>
        <div v-else class="mt-1.5 flex flex-wrap gap-1.5">
          <span v-for="a in x.days" :key="a.id" class="inline-flex items-center gap-1 rounded-md border bg-card px-2 py-1 text-xs">
            {{ day(a.date, { weekday: "short", day: "numeric", month: "short" }) }} · {{ t(`stays.part.${a.part}`) }}
            <button v-if="canEdit" type="button" class="text-muted-foreground hover:text-destructive" :aria-label="t('common.delete')" @click="removeDay(a.id)"><X class="size-3" /></button>
          </span>
        </div>
        <div v-if="canEdit && x.state !== 'past' && draft[x.s.id]" class="mt-2 flex flex-wrap items-center gap-2">
          <Input v-model="draftOf(x.s).date" type="date" :min="x.s.from" :max="x.s.to" class="h-8 w-36 text-xs" :aria-label="t('common.date')" />
          <Select v-model="draftOf(x.s).part">
            <SelectTrigger class="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem v-for="p in PARTS" :key="p" :value="p">{{ t(`stays.part.${p}`) }}</SelectItem>
            </SelectContent>
          </Select>
          <Button size="sm" variant="secondary" class="h-8" @click="addDay(x.s)"><Plus class="size-3.5" />{{ t("stays.addDay") }}</Button>
        </div>
      </div>
    </div>

    <StayDialog v-model:open="dialogOpen" :client-id="clientId" :stay="editing" :default-base="session.baseId" />

    <AlertDialog :open="!!toDelete" @update:open="(o) => { if (!o) toDelete = null }">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("stays.deleteTitle") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ toDelete ? t("stays.deleteText", { from: dateShort(toDelete.from), to: dateShort(toDelete.to) }) : "" }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="confirmDelete">{{ t("common.delete") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Card>
</template>
