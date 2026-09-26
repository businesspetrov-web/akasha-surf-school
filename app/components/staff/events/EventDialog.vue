<!-- app/components/staff/events/EventDialog.vue -->
<!-- Create / edit an online event (Paddle Out type): BG/EN title and description, base, date, time,
     duration, capacity, price and board-rental price. Validates with the same domain rules. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import type { BaseId, SurfEvent } from "@/types/domain"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { today } from "@/lib/domain/core"
import { addDays } from "@/lib/time"
import { createEvent, signupsOf, updateEvent, validateEvent, type EventInput } from "@/lib/domain/events"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ event?: SurfEvent | null }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L } = useI18n()

function blank(): Record<string, string> {
  return {
    titleBg: "",
    titleEn: "",
    descBg: "",
    descEn: "",
    baseId: session.baseId,
    date: addDays(today(dbs.db), 3),
    start: "18:30",
    durationMin: "60",
    capacity: "20",
    price: "10",
    boardRentalPrice: "10",
  }
}
const f = ref<Record<string, string>>(blank())

watch(open, (v) => {
  if (!v) return
  const e = props.event
  f.value = e
    ? {
        titleBg: e.title.bg,
        titleEn: e.title.en,
        descBg: e.description.bg,
        descEn: e.description.en,
        baseId: e.baseId,
        date: e.date,
        start: e.start,
        durationMin: String(e.durationMin),
        capacity: String(e.capacity),
        price: String(e.price),
        boardRentalPrice: String(e.boardRentalPrice),
      }
    : blank()
})

const num = (s: string | undefined): number => (s === undefined || String(s).trim() === "" ? Number.NaN : Number(s))

const input = computed<EventInput>(() => ({
  title: { bg: f.value.titleBg ?? "", en: f.value.titleEn ?? "" },
  description: { bg: f.value.descBg ?? "", en: f.value.descEn ?? "" },
  baseId: (f.value.baseId ?? "perla") as BaseId,
  date: f.value.date ?? "",
  start: f.value.start ?? "",
  durationMin: num(f.value.durationMin),
  capacity: num(f.value.capacity),
  price: num(f.value.price),
  boardRentalPrice: num(f.value.boardRentalPrice),
}))

const taken = computed(() => (props.event ? signupsOf(dbs.db, props.event.id).length : 0))
const error = computed<string | null>(() => {
  const v = validateEvent(dbs.db, input.value)
  if (!v.ok) return t(v.error, v.params)
  if (!props.event && input.value.date < today(dbs.db)) return t("events.dateInPast")
  if (props.event && input.value.capacity < taken.value) return t("events.capacityBelowSignups", { n: taken.value })
  return null
})

function save(): void {
  if (error.value) return
  const res = props.event
    ? run((db, actor) => updateEvent(db, actor, props.event!.id, input.value), "events.saved")
    : run((db, actor) => createEvent(db, actor, input.value), "events.created")
  if (res) open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ event ? t("events.editTitle") : t("events.newTitle") }}</DialogTitle>
        <DialogDescription>{{ t("events.dialogHelp") }}</DialogDescription>
      </DialogHeader>

      <form class="grid gap-4" @submit.prevent="save">
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <Label for="ev-title-bg">{{ t("events.titleBg") }} *</Label>
            <Input id="ev-title-bg" v-model="f.titleBg" maxlength="80" />
          </div>
          <div class="space-y-1.5">
            <Label for="ev-title-en">{{ t("events.titleEn") }}</Label>
            <Input id="ev-title-en" v-model="f.titleEn" maxlength="80" :placeholder="f.titleBg" />
          </div>
          <div class="space-y-1.5">
            <Label for="ev-desc-bg">{{ t("events.descBg") }}</Label>
            <Textarea id="ev-desc-bg" v-model="f.descBg" rows="3" maxlength="600" />
          </div>
          <div class="space-y-1.5">
            <Label for="ev-desc-en">{{ t("events.descEn") }}</Label>
            <Textarea id="ev-desc-en" v-model="f.descEn" rows="3" maxlength="600" />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="col-span-2 space-y-1.5">
            <Label>{{ t("common.base") }}</Label>
            <Select v-model="f.baseId">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="space-y-1.5">
            <Label for="ev-date">{{ t("common.date") }}</Label>
            <Input id="ev-date" v-model="f.date" type="date" />
          </div>
          <div class="space-y-1.5">
            <Label for="ev-start">{{ t("common.time") }}</Label>
            <Input id="ev-start" v-model="f.start" type="time" step="900" />
          </div>
          <div class="space-y-1.5">
            <Label for="ev-dur">{{ t("events.duration") }}</Label>
            <Input id="ev-dur" v-model="f.durationMin" type="number" min="15" step="15" inputmode="numeric" />
          </div>
          <div class="space-y-1.5">
            <Label for="ev-cap">{{ t("events.capacity") }}</Label>
            <Input id="ev-cap" v-model="f.capacity" type="number" min="1" inputmode="numeric" />
          </div>
          <div class="space-y-1.5">
            <Label for="ev-price">{{ t("events.priceEur") }}</Label>
            <Input id="ev-price" v-model="f.price" type="number" min="0" step="0.5" inputmode="decimal" />
          </div>
          <div class="space-y-1.5">
            <Label for="ev-board">{{ t("events.boardPriceEur") }}</Label>
            <Input id="ev-board" v-model="f.boardRentalPrice" type="number" min="0" step="0.5" inputmode="decimal" />
          </div>
        </div>

        <p v-if="error && (event || f.titleBg)" class="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{{ error }}</p>

        <DialogFooter class="gap-2">
          <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!!error">{{ t("common.save") }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
