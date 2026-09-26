<!-- app/components/staff/cash/CashCloseCard.vue -->
<!-- The day close of one base: expected cash (from the payments) vs the cash counted by reception,
     the difference and a note (required when there is a difference). The manager can reopen. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Lock, LockOpen } from "lucide-vue-next"
import type { BaseId } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { money } from "@/lib/domain/core"
import { cashCloseOf, closeCash, expectedCash, reopenCash } from "@/lib/domain/cash"
import { cn } from "@/lib/utils"

const props = defineProps<{ baseId: BaseId; date: string }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, eur, stampShort } = useI18n()

const dialog = ref(false)
const confirmReopen = ref(false)
const counted = ref<string>("")
const note = ref("")

const close = computed(() => cashCloseOf(dbs.db, props.baseId, props.date))
const expected = computed(() => expectedCash(dbs.db, props.baseId, props.date))
const countedNum = computed(() => (String(counted.value).trim() === "" ? Number.NaN : Number(counted.value)))
const diff = computed(() => (Number.isFinite(countedNum.value) ? money(countedNum.value - expected.value) : null))
const formError = computed(() => {
  if (!Number.isFinite(countedNum.value) || countedNum.value < 0) return t("cash.countedInvalid")
  if (diff.value !== 0 && !note.value.trim()) return t("cash.noteRequired")
  return null
})
const isManager = computed(() => session.role === "manager")

watch(dialog, (v) => {
  if (v) {
    counted.value = ""
    note.value = ""
  }
})

function save(): void {
  if (formError.value) return
  const res = run((db, actor) => closeCash(db, actor, { baseId: props.baseId, date: props.date, counted: countedNum.value, note: note.value }), "cash.closedMsg")
  if (res) dialog.value = false
}
function reopen(): void {
  if (!close.value) return
  const id = close.value.id
  run((db, actor) => reopenCash(db, actor, id), "cash.reopenedMsg")
  confirmReopen.value = false
}
function staffName(id: string): string {
  return dbs.db.staff.find((s) => s.id === id)?.name ?? id
}
</script>

<template>
  <Card class="p-5">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h2 class="flex items-center gap-2 font-semibold">
          <component :is="close ? Lock : LockOpen" class="size-4 text-primary" />{{ t("cash.closeTitle") }}
        </h2>
        <p class="mt-0.5 text-xs text-muted-foreground">{{ close ? t("cash.closedBy", { name: staffName(close.by), at: stampShort(close.at) }) : t("cash.notClosed") }}</p>
      </div>
      <StatusPill :status="close ? 'done' : 'scheduled'" :label="close ? t('cash.stateClosed') : t('cash.stateOpen')" :tone="close ? 'green' : 'amber'" />
    </div>

    <dl class="mt-4 grid grid-cols-3 gap-2 text-sm">
      <div class="rounded-lg bg-muted/60 p-2.5">
        <dt class="text-[11px] text-muted-foreground">{{ t("cash.expected") }}</dt>
        <dd class="font-semibold tabular-nums">{{ eur(close ? close.expected : expected) }}</dd>
      </div>
      <div class="rounded-lg bg-muted/60 p-2.5">
        <dt class="text-[11px] text-muted-foreground">{{ t("cash.counted") }}</dt>
        <dd class="font-semibold tabular-nums">{{ close ? eur(close.counted) : "—" }}</dd>
      </div>
      <div :class="cn('rounded-lg p-2.5', close && close.difference !== 0 ? 'bg-destructive/10' : 'bg-muted/60')">
        <dt class="text-[11px] text-muted-foreground">{{ t("cash.difference") }}</dt>
        <dd :class="cn('font-semibold tabular-nums', close && close.difference < 0 && 'text-destructive', close && close.difference > 0 && 'text-warning-foreground')">
          {{ close ? (close.difference > 0 ? "+" : "") + eur(close.difference) : "—" }}
        </dd>
      </div>
    </dl>
    <p v-if="close?.note" class="mt-2 rounded-md bg-muted/40 px-3 py-2 text-xs"><span class="text-muted-foreground">{{ t("common.notes") }}:</span> {{ close.note }}</p>
    <p v-if="close && close.expected !== expected" class="mt-2 text-xs text-warning-foreground">{{ t("cash.changedAfterClose", { now: eur(expected) }) }}</p>

    <div class="mt-4 flex flex-wrap gap-2">
      <Button v-if="!close" @click="dialog = true"><Lock class="size-4" />{{ t("cash.closeAction") }}</Button>
      <Button v-else-if="isManager" variant="outline" @click="confirmReopen = true"><LockOpen class="size-4" />{{ t("cash.reopen") }}</Button>
    </div>

    <Dialog v-model:open="dialog">
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t("cash.closeTitle") }}</DialogTitle>
          <DialogDescription>{{ t("cash.closeHelp") }}</DialogDescription>
        </DialogHeader>
        <form class="space-y-4" @submit.prevent="save">
          <div class="flex items-center justify-between rounded-lg bg-muted px-3 py-2.5 text-sm">
            <span class="text-muted-foreground">{{ t("cash.expected") }}</span>
            <span class="font-semibold tabular-nums">{{ eur(expected) }}</span>
          </div>
          <div class="space-y-1.5">
            <Label for="cc-counted">{{ t("cash.countedInput") }}</Label>
            <Input id="cc-counted" v-model="counted" type="number" min="0" step="0.01" inputmode="decimal" autofocus />
          </div>
          <div v-if="diff !== null" :class="cn('flex items-center justify-between rounded-lg px-3 py-2.5 text-sm', diff === 0 ? 'bg-success/10 text-success' : 'bg-destructive/10 text-destructive')">
            <span>{{ t("cash.difference") }}</span>
            <span class="font-semibold tabular-nums">{{ (diff > 0 ? "+" : "") + eur(diff) }}</span>
          </div>
          <div class="space-y-1.5">
            <Label for="cc-note">{{ t("common.notes") }}<span v-if="diff !== null && diff !== 0"> *</span></Label>
            <Textarea id="cc-note" v-model="note" rows="2" maxlength="300" :placeholder="t('cash.notePlaceholder')" />
          </div>
          <p v-if="formError && String(counted).trim() !== ''" class="text-sm text-destructive">{{ formError }}</p>
          <DialogFooter class="gap-2">
            <Button type="button" variant="outline" @click="dialog = false">{{ t("common.cancel") }}</Button>
            <Button type="submit" :disabled="!!formError">{{ t("cash.closeAction") }}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <AlertDialog :open="confirmReopen" @update:open="confirmReopen = $event">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("cash.reopen") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("cash.reopenText") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.back") }}</AlertDialogCancel>
          <AlertDialogAction @click="reopen">{{ t("cash.reopen") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </Card>
</template>
