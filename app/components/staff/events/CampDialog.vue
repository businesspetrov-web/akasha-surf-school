<!-- app/components/staff/events/CampDialog.vue -->
<!-- Block a slot for a camp (or a plain block): base, date, time inside opening hours (quick
     presets: first / last 2 hours), sports, equipment held from the pools and the reason. Shows the
     bookings in that window before saving, so reception knows whom to call. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { TriangleAlert } from "lucide-vue-next"
import { toast } from "vue-sonner"
import type { BaseId, EquipUse, SlotBlock, SportId } from "@/types/domain"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { baseOf, clientName, today } from "@/lib/domain/core"
import { equipmentLeft } from "@/lib/domain/availability"
import { affectedBookings, createCampBlock, validateBlock, type BlockInput } from "@/lib/domain/events"
import { addDays, fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"

const open = defineModel<boolean>("open", { default: false })
const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L } = useI18n()

const kind = ref<SlotBlock["kind"]>("camp")
const date = ref("")
const start = ref("09:00")
const end = ref("11:00")
const reason = ref("")
const sports = ref<SportId[]>([])
const qty = ref<Record<string, string>>({})

const baseId = computed<BaseId>(() => session.baseId)
const base = computed(() => baseOf(dbs.db, baseId.value))
const pools = computed(() => dbs.db.pools.filter((p) => p.baseId === baseId.value))
const baseSports = computed(() => dbs.db.sports.filter((s) => s.bases.includes(baseId.value)))

watch(open, (v) => {
  if (!v) return
  kind.value = "camp"
  date.value = addDays(today(dbs.db), 1)
  preset("first")
  reason.value = ""
  sports.value = []
  qty.value = {}
})

function preset(which: "first" | "last"): void {
  const o = toMin(base.value.open)
  const c = toMin(base.value.close)
  if (which === "first") {
    start.value = base.value.open
    end.value = fromMin(Math.min(c, o + 120))
  } else {
    start.value = fromMin(Math.max(o, c - 120))
    end.value = base.value.close
  }
}

function toggleSport(id: SportId): void {
  sports.value = sports.value.includes(id) ? sports.value.filter((s) => s !== id) : [...sports.value, id]
}

const equipment = computed<EquipUse[]>(() =>
  Object.entries(qty.value)
    .map(([poolId, v]) => ({ poolId, qty: String(v ?? "").trim() === "" ? 0 : Number(v) }))
    .filter((u) => u.qty !== 0),
)

const input = computed<BlockInput>(() => ({
  baseId: baseId.value,
  date: date.value,
  start: start.value,
  end: end.value,
  kind: kind.value,
  sports: sports.value,
  equipment: equipment.value,
  reason: reason.value,
}))

const error = computed(() => {
  const v = validateBlock(dbs.db, input.value)
  return v.ok ? null : t(v.error, v.params)
})
const timesOk = computed(() => /^\d{2}:\d{2}$/.test(start.value) && /^\d{2}:\d{2}$/.test(end.value) && toMin(end.value) > toMin(start.value))
const affected = computed(() => (timesOk.value && date.value ? affectedBookings(dbs.db, { ...input.value, sports: sports.value }) : []))

function freeIn(poolId: string): number | null {
  if (!timesOk.value || !date.value) return null
  return Math.max(0, equipmentLeft(dbs.db, poolId, date.value, toMin(start.value), toMin(end.value)))
}

function poolLabel(p: { kind: string; tier: string | null }): string {
  return p.tier ? `${t(`equip.${p.kind}`)} · ${t(`tier.${p.tier}`)}` : t(`equip.${p.kind}`)
}

function save(): void {
  if (error.value) return
  const res = run((db, actor) => createCampBlock(db, actor, input.value), kind.value === "camp" ? "events.campCreated" : "events.blockCreated")
  if (res) {
    if (res.affected.length) toast.warning(t("events.affectedToast", { n: res.affected.length }))
    open.value = false
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{{ t("events.newCamp") }} · {{ L(base.name) }}</DialogTitle>
        <DialogDescription>{{ t("events.campHelp") }}</DialogDescription>
      </DialogHeader>

      <form class="grid gap-4" @submit.prevent="save">
        <div class="inline-flex w-fit rounded-md border p-0.5 text-sm">
          <button
            v-for="k in (['camp', 'block'] as const)"
            :key="k"
            type="button"
            :class="cn('rounded px-3 py-1 font-medium', kind === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')"
            @click="kind = k"
          >
            {{ t(`events.kind.${k}`) }}
          </button>
        </div>

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div class="col-span-2 space-y-1.5 sm:col-span-1">
            <Label for="cb-date">{{ t("common.date") }}</Label>
            <Input id="cb-date" v-model="date" type="date" />
          </div>
          <div class="space-y-1.5">
            <Label for="cb-start">{{ t("common.from") }}</Label>
            <Input id="cb-start" v-model="start" type="time" step="900" :min="base.open" :max="base.close" />
          </div>
          <div class="space-y-1.5">
            <Label for="cb-end">{{ t("common.to") }}</Label>
            <Input id="cb-end" v-model="end" type="time" step="900" :min="base.open" :max="base.close" />
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="text-muted-foreground">{{ t("events.hoursOfBase", { open: base.open, close: base.close }) }}</span>
          <Button type="button" size="sm" variant="outline" class="h-7" @click="preset('first')">{{ t("events.firstTwo") }}</Button>
          <Button type="button" size="sm" variant="outline" class="h-7" @click="preset('last')">{{ t("events.lastTwo") }}</Button>
        </div>

        <div class="space-y-1.5">
          <Label>{{ t("events.sportsBlocked") }}</Label>
          <div class="flex flex-wrap gap-1.5">
            <button
              type="button"
              :class="cn('rounded-full border px-2.5 py-1 text-xs font-medium', sports.length === 0 ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground')"
              @click="sports = []"
            >
              {{ t("events.allSports") }}
            </button>
            <button
              v-for="s in baseSports"
              :key="s.id"
              type="button"
              :class="cn('rounded-full border px-2.5 py-1 text-xs font-medium', sports.includes(s.id) ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground')"
              @click="toggleSport(s.id)"
            >
              {{ L(s.name) }}
            </button>
          </div>
        </div>

        <div class="space-y-1.5">
          <Label>{{ t("events.equipmentHeld") }}</Label>
          <div class="divide-y rounded-md border">
            <div v-for="p in pools" :key="p.id" class="flex items-center gap-3 px-3 py-2 text-sm">
              <div class="min-w-0 flex-1">
                <p class="truncate">{{ poolLabel(p) }}</p>
                <p class="text-[11px] text-muted-foreground">
                  {{ t("events.poolOf", { qty: p.qty }) }}<template v-if="freeIn(p.id) !== null"> · {{ t("events.freeInWindow", { n: freeIn(p.id)! }) }}</template>
                </p>
              </div>
              <Input v-model="qty[p.id]" type="number" min="0" :max="p.qty" inputmode="numeric" class="h-8 w-20 text-right" placeholder="0" :aria-label="poolLabel(p)" />
            </div>
          </div>
        </div>

        <div class="space-y-1.5">
          <Label for="cb-reason">{{ t("events.reason") }} *</Label>
          <Input id="cb-reason" v-model="reason" maxlength="120" :placeholder="t('events.reasonPlaceholder')" />
        </div>

        <div v-if="affected.length" class="rounded-md border border-warning/50 bg-warning/10 p-3 text-sm">
          <p class="flex items-center gap-1.5 font-medium text-warning-foreground"><TriangleAlert class="size-4" />{{ t("events.affectedTitle", { n: affected.length }) }}</p>
          <ul class="mt-1.5 space-y-0.5 text-xs">
            <li v-for="b in affected" :key="b.id">{{ b.code }} · {{ b.start }} · {{ L(dbs.db.sports.find((s) => s.id === b.sportId)?.name) }} · {{ clientName(dbs.db, b.clientId) }}</li>
          </ul>
          <p class="mt-1.5 text-xs text-muted-foreground">{{ t("events.affectedHelp") }}</p>
        </div>

        <p v-if="error" class="text-sm text-destructive">{{ error }}</p>

        <DialogFooter class="gap-2">
          <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!!error">{{ t("events.createBlock") }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
