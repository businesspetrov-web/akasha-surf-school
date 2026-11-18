<!-- app/components/staff/lessonreports/LessonReportForm.vue -->
<!-- Dialog where the instructor (or reception / manager) reports how a lesson really went: actual
     minutes, what was taught, topic chips and a level suggestion per participant. Editable until
     the report is confirmed. -->
<script setup lang="ts">
import { computed, reactive, watch } from "vue"
import { ClipboardCheck } from "lucide-vue-next"
import type { Level } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { clientName } from "@/lib/domain/core"
import { LESSON_TOPICS, reportOf, reportOutcome, sessionParticipants } from "@/lib/domain/lessonreports"
import { fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ sessionId: string | null }>()
const emit = defineEmits<{ saved: [] }>()

const dbs = useDb()
const run = useRun()
const { t, L, day } = useI18n()

const s = computed(() => dbs.db.sessions.find((x) => x.id === props.sessionId))
const sport = computed(() => dbs.db.sports.find((x) => x.id === s.value?.sportId))
const existing = computed(() => (s.value ? reportOf(dbs.db, s.value.id) : undefined))
const people = computed(() => (s.value ? sessionParticipants(dbs.db, s.value.id) : []))
const LEVELS: Level[] = ["beginner", "intermediate", "advanced"]

const f = reactive({ minutes: [60] as number[], taught: "", topics: [] as string[], levels: {} as Record<string, Level | ""> })

watch(open, (o) => {
  if (!o || !s.value) return
  const r = existing.value
  f.minutes = [r?.actualMin ?? s.value.durationMin]
  f.taught = r?.taught ?? ""
  f.topics = [...(r?.topics ?? [])]
  f.levels = Object.fromEntries(people.value.map((id) => [id, r?.levelSuggestions.find((x) => x.clientId === id)?.level ?? ""]))
})

const minutes = computed({
  get: () => f.minutes[0] ?? 0,
  set: (v: number) => (f.minutes = [Math.round(Number(v) || 0)]),
})
const max = computed(() => s.value?.durationMin ?? 60)
const valid = computed(() => minutes.value >= 1 && minutes.value <= max.value && (f.taught.trim().length > 0 || f.topics.length > 0))
const end = computed(() => (s.value ? fromMin(toMin(s.value.start) + minutes.value) : ""))

function toggleTopic(k: string): void {
  f.topics = f.topics.includes(k) ? f.topics.filter((x) => x !== k) : [...f.topics, k]
}
function currentLevel(id: string): string {
  const lv = s.value ? dbs.db.clients.find((c) => c.id === id)?.levels[s.value.sportId] : undefined
  return lv ? t(`level.${lv}`) : "—"
}

function save(): void {
  if (!valid.value || !s.value) return
  const id = s.value.id
  const levelSuggestions = Object.entries(f.levels)
    .filter(([, lv]) => !!lv)
    .map(([clientId, level]) => ({ clientId, level: level as Level }))
  const payload = { actualMin: minutes.value, taught: f.taught, topics: f.topics, levelSuggestions }
  if (run((db, actor) => reportOutcome(db, actor, id, payload), "lr.saved")) {
    open.value = false
    emit("saved")
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-lg">
      <DialogHeader>
        <DialogTitle class="flex items-center gap-2"><ClipboardCheck class="size-4.5 text-primary" />{{ existing ? t("lr.form.editTitle") : t("lr.form.title") }}</DialogTitle>
        <DialogDescription v-if="s">{{ L(sport?.name) }} · {{ day(s.date) }} · {{ s.start }} · {{ t("lr.booked", { n: s.durationMin }) }}</DialogDescription>
      </DialogHeader>
      <form v-if="s" class="grid gap-4" @submit.prevent="save">
        <div class="space-y-2">
          <div class="flex items-center justify-between gap-2">
            <Label for="lr-min">{{ t("lr.form.actual") }}</Label>
            <span class="text-xs text-muted-foreground">{{ s.start }}–{{ end }}</span>
          </div>
          <div class="flex items-center gap-3">
            <Slider v-model="f.minutes" :min="5" :max="max" :step="5" class="flex-1" :aria-label="t('lr.form.actual')" />
            <Input id="lr-min" v-model.number="minutes" type="number" inputmode="numeric" :min="1" :max="max" class="w-20 text-right" />
          </div>
          <p v-if="minutes < max" class="text-xs text-warning-foreground">{{ t("lr.form.shortHint", { n: max - minutes }) }}</p>
        </div>

        <div class="space-y-1.5">
          <Label>{{ t("lr.form.topics") }}</Label>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="k in LESSON_TOPICS"
              :key="k"
              type="button"
              :aria-pressed="f.topics.includes(k)"
              :class="cn('rounded-full border px-3 py-1 text-xs transition-colors', f.topics.includes(k) ? 'border-primary bg-primary/10 font-semibold text-primary' : 'hover:bg-accent')"
              @click="toggleTopic(k)"
            >
              {{ t(`lr.topic.${k}`) }}
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <Label for="lr-taught">{{ t("lr.form.taught") }}</Label>
          <Textarea id="lr-taught" v-model="f.taught" rows="3" :placeholder="t('lr.form.taughtPh')" />
        </div>

        <div v-if="people.length" class="space-y-1.5">
          <Label>{{ t("lr.form.levels") }}</Label>
          <ul class="divide-y rounded-md border">
            <li v-for="id in people" :key="id" class="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
              <span class="min-w-0 flex-1 truncate font-medium">{{ clientName(dbs.db, id) }}</span>
              <span class="text-xs text-muted-foreground">{{ t("lr.form.now") }}: {{ currentLevel(id) }}</span>
              <select v-model="f.levels[id]" class="h-8 rounded-md border bg-background px-2 text-xs" :aria-label="t('lr.form.levels')">
                <option value="">{{ t("lr.form.noChange") }}</option>
                <option v-for="lv in LEVELS" :key="lv" :value="lv">{{ t(`level.${lv}`) }}</option>
              </select>
            </li>
          </ul>
        </div>

        <p v-if="!valid" class="text-xs text-muted-foreground">{{ t("lr.form.needContent") }}</p>
        <DialogFooter class="gap-2">
          <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!valid">{{ t("lr.form.submit") }}</Button>
        </DialogFooter>
      </form>
    </DialogScrollContent>
  </Dialog>
</template>
