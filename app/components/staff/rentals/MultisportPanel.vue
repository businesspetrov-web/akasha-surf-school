<!-- app/components/staff/rentals/MultisportPanel.vue -->
<!-- MultiSport marks: the card is checked in MultiSport's own system; here the team only marks
     who used which of the 4 sports today. Deletable for 15 minutes, then greyed out and locked. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CheckCheck, Lock, Trash2, UserRound, UserRoundPen } from "lucide-vue-next"
import type { BaseId, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { sportOf, today } from "@/lib/domain/core"
import { addMultisportCheckin, multisportLocked, multisportToday, multisportUndoLeft, removeMultisportCheckin } from "@/lib/domain/multisport"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

const props = defineProps<{ baseId: BaseId }>()
const dbs = useDb()
const run = useRun()
const { t, L } = useI18n()

const who = ref<"client" | "name">("client")
const clientId = ref<string | null>(null)
const name = ref("")
const sportId = ref<SportId | null>(null)
const toDelete = ref<string | null>(null)
const deleteOpen = ref(false)

const sports = computed(() => dbs.db.sports.filter((s) => s.multisport && s.bases.includes(props.baseId)))
const list = computed(() =>
  dbs.db.multisport.filter((c) => c.baseId === props.baseId && c.date === today(dbs.db)).sort((a, b) => b.at.localeCompare(a.at)),
)
const perSport = computed(() => sports.value.map((s) => ({ s, n: list.value.filter((c) => c.sportId === s.id).length })))

const effectiveName = computed(() => (who.value === "name" ? name.value.trim() : ""))
const dup = computed(() => {
  const cid = who.value === "client" ? clientId.value : null
  if (!cid && effectiveName.value.length < 2) return undefined
  const n = cid ? (dbs.db.clients.find((c) => c.id === cid) ?? null) : null
  return multisportToday(dbs.db, { clientId: cid, name: n ? `${n.firstName} ${n.lastName}` : effectiveName.value })
})
const valid = computed(() => !!sportId.value && !dup.value && (who.value === "client" ? !!clientId.value : effectiveName.value.length >= 2))

function staffName(id: string): string {
  return dbs.db.staff.find((s) => s.id === id)?.name.split(" ")[0] ?? id
}

function submit(): void {
  if (!valid.value || !sportId.value) return
  const res = run(
    (db, actor) =>
      addMultisportCheckin(db, actor, { clientId: who.value === "client" ? clientId.value : null, name: effectiveName.value, sportId: sportId.value!, baseId: props.baseId }),
    "ms.added",
  )
  if (res) {
    clientId.value = null
    name.value = ""
    sportId.value = null
  }
}

function askDelete(id: string): void {
  toDelete.value = id
  deleteOpen.value = true
}
function confirmDelete(): void {
  const id = toDelete.value
  deleteOpen.value = false
  if (id) run((db, actor) => removeMultisportCheckin(db, actor, id), "ms.removed")
}
const seg = (on: boolean) => cn("flex h-10 flex-1 items-center justify-center gap-1.5 rounded-md border text-sm font-medium transition-colors", on ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-[minmax(0,380px)_1fr]">
    <Card>
      <CardHeader class="pb-3">
        <CardTitle class="flex items-center gap-1.5 text-base">{{ t("ms.newTitle") }} <InfoHint :text="t('ms.hint', { min: dbs.db.settings.multisportUndoMinutes })" /></CardTitle>
        <CardDescription>{{ t("ms.newDesc") }}</CardDescription>
      </CardHeader>
      <CardContent class="space-y-4">
        <div class="flex gap-2">
          <button type="button" :class="seg(who === 'client')" @click="who = 'client'"><UserRound class="size-4" />{{ t("ms.byClient") }}</button>
          <button type="button" :class="seg(who === 'name')" @click="who = 'name'"><UserRoundPen class="size-4" />{{ t("ms.byName") }}</button>
        </div>
        <ClientPicker v-if="who === 'client'" v-model="clientId" :include-children="true" />
        <div v-else class="space-y-1.5">
          <Label for="ms-name">{{ t("common.name") }}</Label>
          <Input id="ms-name" v-model="name" class="h-10" maxlength="60" :placeholder="t('ms.namePh')" />
        </div>
        <div class="space-y-1.5">
          <Label>{{ t("common.sport") }}</Label>
          <div class="grid grid-cols-2 gap-2">
            <button v-for="s in sports" :key="s.id" type="button" :class="cn(seg(sportId === s.id), 'h-14')" @click="sportId = s.id">
              <AppIcon :name="s.icon" class="size-4" />{{ L(s.name) }}
            </button>
          </div>
        </div>
        <p v-if="dup" class="rounded-md bg-warning/15 px-3 py-2 text-xs font-medium text-warning-foreground">{{ t("ms.oncePerDay", { at: dup.at.slice(11, 16) }) }}</p>
        <Button class="h-11 w-full text-base" :disabled="!valid" @click="submit"><CheckCheck class="size-5" />{{ t("ms.add") }}</Button>
      </CardContent>
    </Card>

    <Card>
      <CardHeader class="pb-3">
        <CardTitle class="text-base">{{ t("ms.todayTitle", { n: list.length }) }}</CardTitle>
        <div class="flex flex-wrap gap-1.5 pt-1">
          <span v-for="p in perSport" :key="p.s.id" class="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs">
            <AppIcon :name="p.s.icon" class="size-3" />{{ L(p.s.name) }} <b class="tabular-nums">{{ p.n }}</b>
          </span>
        </div>
      </CardHeader>
      <CardContent>
        <EmptyState v-if="!list.length" :title="t('ms.empty')" />
        <ul v-else class="divide-y">
          <li v-for="c in list" :key="c.id" :class="cn('flex items-center gap-3 py-2.5', multisportLocked(dbs.db, c) && 'opacity-50')">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-full bg-rented/15 text-rented">
              <AppIcon :name="sportOf(dbs.db, c.sportId).icon" class="size-4" />
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{{ c.name }} <span v-if="!c.clientId" class="text-xs font-normal text-muted-foreground">({{ t("ms.noProfile") }})</span></p>
              <p class="text-xs text-muted-foreground">{{ L(sportOf(dbs.db, c.sportId).name) }} · {{ c.at.slice(11, 16) }} · {{ staffName(c.by) }}</p>
            </div>
            <Button v-if="!multisportLocked(dbs.db, c)" variant="outline" size="sm" class="h-9 shrink-0" @click="askDelete(c.id)">
              <Trash2 class="size-3.5" />{{ t("ms.undo", { min: multisportUndoLeft(dbs.db, c) }) }}
            </Button>
            <span v-else class="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground" :title="t('ms.lockedHint')"><Lock class="size-3.5" />{{ t("ms.lockedShort") }}</span>
          </li>
        </ul>
      </CardContent>
    </Card>

    <AlertDialog v-model:open="deleteOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("ms.deleteTitle") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("ms.deleteDesc") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="confirmDelete">{{ t("common.delete") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
