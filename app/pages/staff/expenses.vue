<!-- app/pages/staff/expenses.vue -->
<!-- Expenses: reception and the manager enter them; only the manager sees the history and totals.
     Reception sees a confirmation of what it entered itself today. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { CircleCheck, Receipt, Trash2 } from "lucide-vue-next"
import type { BaseId, Expense } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { today } from "@/lib/domain/core"
import { addExpense, expenseTotals, removeExpense, validateExpense, visibleExpenses } from "@/lib/domain/expenses"
import { presetRange } from "@/lib/domain/reports"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, eur, dateShort } = useI18n()

const isManager = computed(() => session.role === "manager")
const todayIso = computed(() => today(dbs.db))

// ---- entry form
const f = ref({ date: todayIso.value, baseId: session.baseId as BaseId, category: "", amount: "" as string | number, note: "" })
watch(
  () => session.baseId,
  (b) => (f.value.baseId = b),
)
const input = computed(() => ({
  date: isManager.value ? f.value.date : todayIso.value,
  baseId: isManager.value ? f.value.baseId : session.baseId,
  category: f.value.category,
  amount: String(f.value.amount).trim() === "" ? Number.NaN : Number(f.value.amount),
  note: f.value.note,
}))
const formError = computed(() => {
  if (!session.actor) return t("common.forbidden")
  const v = validateExpense(dbs.db, session.actor, input.value)
  return v.ok ? null : t(v.error, v.params)
})
const touched = computed(() => !!f.value.category || String(f.value.amount).trim() !== "")
const last = ref<Expense | null>(null)

function save(): void {
  if (formError.value) return
  const res = run((db, actor) => addExpense(db, actor, input.value), "expenses.saved")
  if (res) {
    last.value = res
    f.value.amount = ""
    f.value.note = ""
  }
}

// ---- reception: own entries today
const mine = computed(() => (session.actor ? visibleExpenses(dbs.db, session.actor) : []))
const mineTotal = computed(() => expenseTotals(mine.value).total)

// ---- manager: history
const range = ref(presetRange("month", todayIso.value, dbs.db.settings.seasonStart, dbs.db.settings.seasonEnd))
const baseFilter = ref<"all" | BaseId>("all")
const catFilter = ref<string>("all")
const history = computed(() =>
  mine.value.filter(
    (e) =>
      isManager.value &&
      e.date >= range.value.from &&
      e.date <= range.value.to &&
      (baseFilter.value === "all" || e.baseId === baseFilter.value) &&
      (catFilter.value === "all" || e.category === catFilter.value),
  ),
)
const totals = computed(() => expenseTotals(history.value))
const catBars = computed(() =>
  Object.entries(totals.value.byCategory)
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value),
)
const allCategories = computed(() => [...new Set([...dbs.db.settings.expenseCategories, ...dbs.db.expenses.map((e) => e.category)])])

const removing = ref<Expense | null>(null)
function doRemove(): void {
  if (!removing.value) return
  const id = removing.value.id
  run((db, actor) => removeExpense(db, actor, id), "expenses.removed")
  removing.value = null
}
function baseName(id: BaseId): string {
  return L(dbs.db.bases.find((b) => b.id === id)?.name).split(" ")[0] ?? id
}
function staffName(id: string): string {
  return dbs.db.staff.find((s) => s.id === id)?.name ?? id
}
function preset(p: "week" | "month" | "season"): void {
  range.value = presetRange(p, todayIso.value, dbs.db.settings.seasonStart, dbs.db.settings.seasonEnd)
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('expenses.pageTitle')" :description="isManager ? t('expenses.pageDescManager') : t('expenses.pageDescReception')" />

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-5">
      <Card class="p-5 lg:col-span-2">
        <h2 class="mb-4 flex items-center gap-2 font-semibold"><Receipt class="size-4 text-primary" />{{ t("expenses.newTitle") }}</h2>
        <form class="grid gap-3" @submit.prevent="save">
          <div class="grid grid-cols-2 gap-3">
            <div class="space-y-1.5">
              <Label for="ex-date">{{ t("common.date") }}</Label>
              <Input v-if="isManager" id="ex-date" v-model="f.date" type="date" :max="todayIso" />
              <Input v-else id="ex-date" :model-value="todayIso" type="date" disabled />
            </div>
            <div class="space-y-1.5">
              <Label>{{ t("common.base") }}</Label>
              <Select v-if="isManager" v-model="f.baseId">
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
                </SelectContent>
              </Select>
              <Input v-else :model-value="L(dbs.db.bases.find((b) => b.id === session.baseId)?.name)" disabled />
            </div>
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("expenses.category") }} *</Label>
            <Select v-model="f.category">
              <SelectTrigger><SelectValue :placeholder="t('expenses.pickCategory')" /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="c in dbs.db.settings.expenseCategories" :key="c" :value="c">{{ c }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="space-y-1.5">
            <Label for="ex-amount">{{ t("expenses.amountEur") }} *</Label>
            <Input id="ex-amount" v-model="f.amount" type="number" min="0.01" step="0.01" inputmode="decimal" />
          </div>
          <div class="space-y-1.5">
            <Label for="ex-note">{{ t("common.notes") }} <span class="text-muted-foreground">({{ t("common.optional") }})</span></Label>
            <Input id="ex-note" v-model="f.note" maxlength="200" :placeholder="t('expenses.notePlaceholder')" />
          </div>
          <p v-if="formError && touched" class="text-sm text-destructive">{{ formError }}</p>
          <Button type="submit" :disabled="!!formError">{{ t("expenses.save") }}</Button>
        </form>
        <div v-if="last" class="mt-4 flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 p-3 text-sm">
          <CircleCheck class="mt-0.5 size-4 shrink-0 text-success" />
          <p>{{ t("expenses.confirmation", { amount: eur(last.amount), category: last.category, date: dateShort(last.date) }) }}</p>
        </div>
      </Card>

      <!-- reception: own entries today -->
      <Card v-if="!isManager" class="p-5 lg:col-span-3">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="font-semibold">{{ t("expenses.mineToday") }}</h2>
          <span class="text-sm font-semibold tabular-nums">{{ eur(mineTotal) }}</span>
        </div>
        <p v-if="mine.length === 0" class="py-6 text-center text-sm text-muted-foreground">{{ t("expenses.noneToday") }}</p>
        <ul v-else class="divide-y text-sm">
          <li v-for="e in mine" :key="e.id" class="flex items-center justify-between gap-3 py-2">
            <span class="min-w-0">
              <span class="block truncate font-medium">{{ e.category }}</span>
              <span v-if="e.note" class="block truncate text-xs text-muted-foreground">{{ e.note }}</span>
            </span>
            <span class="tabular-nums">{{ eur(e.amount) }}</span>
          </li>
        </ul>
        <p class="mt-3 text-[11px] text-muted-foreground">{{ t("expenses.managerOnlyNote") }}</p>
      </Card>

      <!-- manager: totals by category -->
      <Card v-else class="p-5 lg:col-span-3">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-semibold">{{ t("expenses.byCategory") }}</h2>
          <span class="text-lg font-bold tabular-nums">{{ eur(totals.total) }}</span>
        </div>
        <BarList v-if="catBars.length" :items="catBars" :format="eur" />
        <p v-else class="py-6 text-center text-sm text-muted-foreground">{{ t("expenses.noneInPeriod") }}</p>
      </Card>
    </div>

    <Card v-if="isManager" class="p-0">
      <div class="flex flex-col gap-3 p-5 pb-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-semibold">{{ t("expenses.history") }} <span class="text-sm font-normal text-muted-foreground">({{ history.length }})</span></h2>
          <div class="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" @click="preset('week')">{{ t("reports.preset.week") }}</Button>
            <Button size="sm" variant="outline" @click="preset('month')">{{ t("reports.preset.month") }}</Button>
            <Button size="sm" variant="outline" @click="preset('season')">{{ t("reports.preset.season") }}</Button>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Input v-model="range.from" type="date" :aria-label="t('common.from')" />
          <Input v-model="range.to" type="date" :aria-label="t('common.to')" />
          <Select v-model="baseFilter">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("reports.allBases") }}</SelectItem>
              <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
            </SelectContent>
          </Select>
          <Select v-model="catFilter">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("expenses.allCategories") }}</SelectItem>
              <SelectItem v-for="c in allCategories" :key="c" :value="c">{{ c }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <p v-if="history.length === 0" class="px-5 pb-6 text-sm text-muted-foreground">{{ t("expenses.noneInPeriod") }}</p>
      <div v-else class="max-h-[28rem] overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("common.date") }}</TableHead>
              <TableHead>{{ t("common.base") }}</TableHead>
              <TableHead>{{ t("expenses.category") }}</TableHead>
              <TableHead class="hidden md:table-cell">{{ t("common.notes") }}</TableHead>
              <TableHead class="hidden sm:table-cell">{{ t("expenses.by") }}</TableHead>
              <TableHead class="text-right">{{ t("common.amount") }}</TableHead>
              <TableHead class="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="e in history" :key="e.id">
              <TableCell class="tabular-nums">{{ dateShort(e.date) }}</TableCell>
              <TableCell>{{ baseName(e.baseId) }}</TableCell>
              <TableCell>{{ e.category }}</TableCell>
              <TableCell class="hidden max-w-[14rem] truncate text-xs md:table-cell">{{ e.note }}</TableCell>
              <TableCell class="hidden text-xs text-muted-foreground sm:table-cell">{{ staffName(e.by) }}</TableCell>
              <TableCell class="text-right tabular-nums font-medium">{{ eur(e.amount) }}</TableCell>
              <TableCell class="text-right">
                <Button size="icon-sm" variant="ghost" class="text-muted-foreground hover:text-destructive" :aria-label="t('common.delete')" @click="removing = e">
                  <Trash2 class="size-3.5" />
                </Button>
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </Card>

    <AlertDialog :open="!!removing" @update:open="(v: boolean) => { if (!v) removing = null }">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("expenses.removeTitle") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ removing ? `${dateShort(removing.date)} · ${removing.category} · ${eur(removing.amount)}` : "" }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.back") }}</AlertDialogCancel>
          <AlertDialogAction @click="doRemove">{{ t("common.delete") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
