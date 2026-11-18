<!-- app/components/staff/instructors/CommissionPanel.vue -->
<!-- Monthly commission estimate per instructor (lessons, hours, revenue, %, amount), "Save month
     totals" (one CommissionClose per instructor and month; re-saving replaces) and the history. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Save } from "lucide-vue-next"
import { toast } from "vue-sonner"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { today } from "@/lib/domain/core"
import { commissionFor, savedMonth, saveMonth } from "@/lib/domain/instructors"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

const dbs = useDb()
const run = useRun()
const { t, eur, stampShort, locale } = useI18n()

const current = computed(() => today(dbs.db).slice(0, 7))
// Months of the season up to the current one (the current month first).
const months = computed(() => {
  const out: string[] = []
  const start = dbs.db.settings.seasonStart.slice(0, 7)
  let [y, m] = start.split("-").map(Number) as [number, number]
  for (let k = 0; k < 24; k++) {
    const key = `${y}-${String(m).padStart(2, "0")}`
    if (key > current.value) break
    out.push(key)
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  for (const c of dbs.db.commissionCloses) if (!out.includes(c.month)) out.push(c.month)
  if (!out.includes(current.value)) out.push(current.value)
  return out.sort().reverse()
})
const month = ref(current.value)

function monthLabel(m: string): string {
  return new Date(`${m}-15T12:00:00`).toLocaleDateString(locale.value, { month: "long", year: "numeric" })
}

const rows = computed(() =>
  dbs.db.instructors
    .map((i) => ({ ins: i, est: commissionFor(dbs.db, i.id, month.value), saved: savedMonth(dbs.db, i.id, month.value) }))
    .filter((r) => r.ins.active || r.est.lessons > 0 || r.saved)
    .sort((a, b) => b.est.revenue - a.est.revenue || a.ins.name.localeCompare(b.ins.name)),
)
const totals = computed(() => ({
  lessons: rows.value.reduce((n, r) => n + r.est.lessons, 0),
  hours: rows.value.reduce((n, r) => n + r.est.hours, 0),
  revenue: rows.value.reduce((n, r) => n + r.est.revenue, 0),
  amount: rows.value.reduce((n, r) => n + r.est.amount, 0),
}))
const anySaved = computed(() => rows.value.some((r) => r.saved))
const confirmOpen = ref(false)

function saveAll(): void {
  confirmOpen.value = false
  let n = 0
  for (const r of rows.value) {
    if (r.est.lessons === 0 && !r.saved) continue
    if (run((db, actor) => saveMonth(db, actor, r.ins.id, month.value))) n += 1
  }
  if (n > 0) toast.success(t("ins.monthSaved", { n, month: monthLabel(month.value) }))
  else toast.info(t("ins.monthNothing"))
}

const history = computed(() => {
  const byMonth = new Map<string, typeof dbs.db.commissionCloses>()
  for (const c of dbs.db.commissionCloses) byMonth.set(c.month, [...(byMonth.get(c.month) ?? []), c])
  return [...byMonth.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([m, list]) => ({ month: m, list, amount: list.reduce((n, c) => n + c.amount, 0), revenue: list.reduce((n, c) => n + c.revenue, 0), savedAt: list.map((c) => c.savedAt).sort().reverse()[0] ?? "" }))
})
const insName = (id: string) => dbs.db.instructors.find((i) => i.id === id)?.name ?? id
const fmtH = (h: number) => (Math.round(h * 10) / 10).toString()
</script>

<template>
  <div class="space-y-4">
    <Card class="space-y-3 p-4">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="mr-auto flex items-center gap-1.5 font-semibold">{{ t("ins.estimateTitle") }} <InfoHint :text="t('ins.estimateHint')" /></h2>
        <Select v-model="month">
          <SelectTrigger class="h-10 w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="m in months" :key="m" :value="m">{{ monthLabel(m) }}</SelectItem>
          </SelectContent>
        </Select>
        <Button class="h-10" :disabled="month > current" @click="anySaved ? (confirmOpen = true) : saveAll()"><Save class="size-4" />{{ t("ins.saveMonth") }}</Button>
      </div>

      <div class="-mx-4 overflow-x-auto px-4">
        <Table class="min-w-[620px]">
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("ins.instructor") }}</TableHead>
              <TableHead class="text-right">{{ t("ins.lessons") }}</TableHead>
              <TableHead class="text-right">{{ t("ins.hours") }}</TableHead>
              <TableHead class="text-right">{{ t("ins.revenue") }}</TableHead>
              <TableHead class="text-right">%</TableHead>
              <TableHead class="text-right">{{ t("ins.amount") }}</TableHead>
              <TableHead>{{ t("ins.saved") }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="r in rows" :key="r.ins.id">
              <TableCell>
                <span class="inline-flex items-center gap-2 font-medium"><span class="size-2.5 rounded-full" :style="{ background: r.ins.color }" />{{ r.ins.name }}</span>
                <span class="block text-[11px] text-muted-foreground tabular-nums">
                  {{ t("type.individual") }} {{ r.est.byType.individual.lessons }} · {{ eur(r.est.byType.individual.amount) }} — {{ t("type.group") }} {{ r.est.byType.group.lessons }} · {{ eur(r.est.byType.group.amount) }}
                </span>
              </TableCell>
              <TableCell class="text-right tabular-nums">{{ r.est.lessons }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ fmtH(r.est.hours) }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ eur(r.est.revenue) }}</TableCell>
              <TableCell class="text-right text-xs tabular-nums">{{ r.est.byType.individual.pct }} / {{ r.est.byType.group.pct }}</TableCell>
              <TableCell class="text-right font-semibold tabular-nums">{{ eur(r.est.amount) }}</TableCell>
              <TableCell>
                <StatusPill
                  v-if="r.saved"
                  status="saved"
                  :tone="r.saved.amount === r.est.amount ? 'green' : 'amber'"
                  :label="r.saved.amount === r.est.amount ? t('ins.savedOk') : t('ins.savedDiff', { amount: eur(r.saved.amount) })"
                />
                <span v-else class="text-xs text-muted-foreground">—</span>
              </TableCell>
            </TableRow>
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell class="font-semibold">{{ t("common.total") }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ totals.lessons }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ fmtH(totals.hours) }}</TableCell>
              <TableCell class="text-right tabular-nums">{{ eur(totals.revenue) }}</TableCell>
              <TableCell />
              <TableCell class="text-right font-bold tabular-nums">{{ eur(totals.amount) }}</TableCell>
              <TableCell />
            </TableRow>
          </TableFooter>
        </Table>
      </div>
      <p class="text-xs text-muted-foreground">{{ t("ins.estimateFoot") }}</p>
    </Card>

    <Card class="space-y-2 p-4">
      <h2 class="font-semibold">{{ t("ins.historyTitle") }}</h2>
      <p v-if="!history.length" class="py-4 text-center text-sm text-muted-foreground">{{ t("ins.historyEmpty") }}</p>
      <div v-for="h in history" :key="h.month" class="rounded-md border p-3">
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <p class="font-medium capitalize">{{ monthLabel(h.month) }}</p>
          <p class="text-sm tabular-nums">
            <span class="text-muted-foreground">{{ t("ins.revenue") }} {{ eur(h.revenue) }} ·</span>
            <span class="font-semibold"> {{ eur(h.amount) }}</span>
          </p>
        </div>
        <ul class="mt-1.5 grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
          <li v-for="c in h.list" :key="c.id" class="flex justify-between gap-2 tabular-nums">
            <span class="truncate">{{ insName(c.instructorId) }} · {{ c.lessons }} {{ t("ins.lessonsShort") }} · {{ fmtH(c.hours) }} {{ t("common.hours") }}</span>
            <span class="text-foreground">{{ eur(c.amount) }}</span>
          </li>
        </ul>
        <p class="mt-1.5 text-[11px] text-muted-foreground">{{ t("ins.savedAt", { at: stampShort(h.savedAt) }) }}</p>
      </div>
    </Card>

    <AlertDialog v-model:open="confirmOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("ins.resaveTitle") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("ins.resaveDesc", { month: monthLabel(month) }) }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="saveAll">{{ t("ins.saveMonth") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
