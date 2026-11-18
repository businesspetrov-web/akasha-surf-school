<!-- app/components/staff/lessonreports/LessonReportConfirm.vue -->
<!-- Reception / manager confirms a lesson report: per booking the original amount and the prorated
     final (editable), what will happen to the money (reduce the unpaid line / credit back / package —
     no change), and which level suggestions to accept. -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue"
import { CheckCheck } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { clientName } from "@/lib/domain/core"
import { confirmReport, proposeFinals } from "@/lib/domain/lessonreports"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import LessonReportSummary from "./LessonReportSummary.vue"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ reportId: string | null }>()
const emit = defineEmits<{ confirmed: [] }>()

const dbs = useDb()
const run = useRun()
const { t, L, eur, day } = useI18n()

const report = computed(() => dbs.db.lessonReports.find((r) => r.id === props.reportId))
const s = computed(() => dbs.db.sessions.find((x) => x.id === report.value?.sessionId))
const sport = computed(() => dbs.db.sports.find((x) => x.id === s.value?.sportId))
const rows = computed(() => (report.value && open.value ? proposeFinals(dbs.db, report.value.id) : []))

const finals = reactive<Record<string, string>>({})
const accept = ref<string[]>([])
watch(open, (o) => {
  if (!o) return
  for (const k of Object.keys(finals)) delete finals[k]
  for (const r of rows.value) finals[r.booking.id] = String(r.proposed)
  accept.value = report.value?.levelSuggestions.map((l) => l.clientId) ?? []
})

const parse = (v: string | undefined): number => Number(String(v ?? "").replace(",", "."))
function valueOf(id: string, original: number): number {
  const n = parse(finals[id])
  return Number.isFinite(n) ? n : original
}
function invalid(id: string, original: number): boolean {
  const n = parse(finals[id])
  return finals[id] === "" || !Number.isFinite(n) || n < 0 || n > original
}
const editable = (mode: string) => mode !== "package" && mode !== "free"
const valid = computed(() => rows.value.every((r) => !editable(r.mode) || !invalid(r.booking.id, r.original)))
const totals = computed(() => ({
  original: rows.value.reduce((n, r) => n + r.original, 0),
  final: rows.value.reduce((n, r) => n + (editable(r.mode) ? valueOf(r.booking.id, r.original) : r.original), 0),
}))

function effect(mode: string, original: number, final: number): string {
  if (!editable(mode)) return t(`lr.effect.${mode}`)
  if (final >= original) return t("lr.effect.none")
  return t(`lr.effect.${mode}`, { amount: eur(original - final) })
}

function toggleAccept(id: string): void {
  accept.value = accept.value.includes(id) ? accept.value.filter((x) => x !== id) : [...accept.value, id]
}

function confirm(): void {
  if (!valid.value || !report.value) return
  const id = report.value.id
  const list = rows.value.filter((r) => editable(r.mode)).map((r) => ({ bookingId: r.booking.id, final: valueOf(r.booking.id, r.original) }))
  const acceptLevels = [...accept.value]
  if (run((db, actor) => confirmReport(db, actor, id, list, { acceptLevels }), "lr.confirmed")) {
    open.value = false
    emit("confirmed")
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-xl">
      <DialogHeader>
        <DialogTitle>{{ t("lr.confirm.title") }}</DialogTitle>
        <DialogDescription v-if="s">{{ L(sport?.name) }} · {{ day(s.date) }} · {{ s.start }} · {{ dbs.db.instructors.find((i) => i.id === s!.instructorId)?.name }}</DialogDescription>
      </DialogHeader>
      <div v-if="report && s" class="grid gap-4">
        <LessonReportSummary :report="report" />

        <div>
          <p class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t("lr.confirm.amounts") }}</p>
          <ul class="divide-y rounded-md border">
            <li v-for="r in rows" :key="r.booking.id" class="grid gap-1.5 px-3 py-2 text-sm">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-semibold">{{ r.booking.code }}</span>
                <span class="min-w-0 flex-1 truncate text-muted-foreground">{{ clientName(dbs.db, r.booking.clientId) }}</span>
                <span class="text-xs text-muted-foreground">{{ t("lr.confirm.original") }} <span class="tabular-nums font-medium text-foreground">{{ eur(r.original) }}</span></span>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <template v-if="editable(r.mode)">
                  <label :for="`fin-${r.booking.id}`" class="text-xs text-muted-foreground">{{ t("lr.confirm.final") }} €</label>
                  <Input
                    :id="`fin-${r.booking.id}`"
                    v-model="finals[r.booking.id]"
                    inputmode="decimal"
                    :class="cn('h-8 w-24 text-right tabular-nums', invalid(r.booking.id, r.original) && 'border-destructive')"
                  />
                  <span v-if="r.proposed !== r.original" class="text-[11px] text-muted-foreground">{{ t("lr.confirm.proposed", { amount: eur(r.proposed) }) }}</span>
                </template>
                <span class="ml-auto text-xs" :class="r.mode === 'package' ? 'text-primary' : 'text-muted-foreground'">{{ effect(r.mode, r.original, valueOf(r.booking.id, r.original)) }}</span>
              </div>
            </li>
          </ul>
          <p v-if="!rows.length" class="rounded-md bg-muted p-3 text-sm text-muted-foreground">{{ t("lr.confirm.noBookings") }}</p>
          <p v-else class="mt-2 flex justify-between text-sm">
            <span class="text-muted-foreground">{{ t("common.total") }}</span>
            <span class="tabular-nums"><span v-if="totals.final !== totals.original" class="mr-1.5 text-muted-foreground line-through">{{ eur(totals.original) }}</span><span class="font-semibold">{{ eur(totals.final) }}</span></span>
          </p>
        </div>

        <div v-if="report.levelSuggestions.length">
          <p class="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t("lr.confirm.levels") }}</p>
          <label v-for="l in report.levelSuggestions" :key="l.clientId" class="flex cursor-pointer items-center gap-2 py-1 text-sm">
            <input type="checkbox" class="size-4 accent-[var(--primary)]" :checked="accept.includes(l.clientId)" @change="toggleAccept(l.clientId)" />
            {{ clientName(dbs.db, l.clientId) }} → <span class="font-medium">{{ t(`level.${l.level}`) }}</span>
          </label>
        </div>
        <p class="text-xs text-muted-foreground">{{ t("lr.confirm.hint") }}</p>
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button :disabled="!valid || !report" @click="confirm"><CheckCheck />{{ t("lr.confirm.submit") }}</Button>
      </DialogFooter>
    </DialogScrollContent>
  </Dialog>
</template>
