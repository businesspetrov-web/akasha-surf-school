<!-- app/components/staff/schedule/SlotBlockDialog.vue -->
<!-- Block time at the base (reception / manager): window, optional sports, reason. Before saving it
     lists the bookings already in the window — they stay booked and reception handles each by hand.
     With `block` set it shows an existing block/camp and lets reception remove a plain block. -->
<script setup lang="ts">
import { computed, reactive, watch } from "vue"
import { Ban, Tent, TriangleAlert } from "lucide-vue-next"
import { toast } from "vue-sonner"
import type { BaseId, SlotBlock, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { affectedByBlock, createBlock, removeBlock, validateBlock } from "@/lib/domain/blocks"
import { clientName } from "@/lib/domain/core"
import { seesMoney } from "@/lib/domain/schedule"
import { fromMin, toMin } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ baseId: BaseId; date: string; block?: SlotBlock | null; start?: string }>()
const emit = defineEmits<{ openBooking: [string] }>()

const dbs = useDb()
const me = useSession()
const run = useRun()
const { t, L, day } = useI18n()

const base = computed(() => dbs.db.bases.find((b) => b.id === props.baseId)!)
const times = computed(() => {
  const out: string[] = []
  for (let m = toMin(base.value.open); m <= toMin(base.value.close); m += 30) out.push(fromMin(m))
  return out
})
const sports = computed(() => dbs.db.sports.filter((s) => s.bases.includes(props.baseId)))
const f = reactive({ date: "", start: "", end: "", sports: [] as SportId[], reason: "" })

watch(open, (o) => {
  if (!o || props.block) return
  const start = props.start && times.value.includes(props.start) ? props.start : base.value.open
  Object.assign(f, { date: props.date, start, end: fromMin(Math.min(toMin(start) + 120, toMin(base.value.close))), sports: [], reason: "" })
})

const viewing = computed(() => props.block ?? null)
const input = computed(() => ({ baseId: props.baseId, date: f.date, start: f.start, end: f.end, sports: f.sports, reason: f.reason }))
const valid = computed(() => validateBlock(dbs.db, input.value))
const errorText = computed(() => (valid.value.ok ? "" : t(valid.value.error, valid.value.params)))
const affected = computed(() => {
  if (viewing.value) return affectedByBlock(dbs.db, viewing.value)
  return f.start && f.end && f.start < f.end ? affectedByBlock(dbs.db, input.value) : []
})
const canManage = computed(() => seesMoney(me.role))
const createdBy = computed(() => dbs.db.staff.find((s) => s.id === viewing.value?.createdBy)?.name ?? viewing.value?.createdBy ?? "")

function toggle(id: SportId): void {
  f.sports = f.sports.includes(id) ? f.sports.filter((x) => x !== id) : [...f.sports, id]
}
function save(): void {
  if (!valid.value.ok) return
  const res = run((db, actor) => createBlock(db, actor, input.value))
  if (!res) return
  toast.success(res.affected.length ? t("sc.block.createdAffected", { n: res.affected.length }) : t("sc.block.created"))
  open.value = false
}
function remove(): void {
  const b = viewing.value
  if (b && run((db, actor) => removeBlock(db, actor, b.id), "sc.block.removed")) open.value = false
}
function openBooking(bid: string): void {
  open.value = false
  emit("openBooking", bid)
}
function sportName(id: SportId): string {
  return L(dbs.db.sports.find((s) => s.id === id)?.name)
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-lg">
      <!-- view an existing block / camp -->
      <template v-if="viewing">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2">
            <component :is="viewing.kind === 'camp' ? Tent : Ban" class="size-4" />
            {{ viewing.kind === "camp" ? t("sc.block.camp") : t("sc.block.block") }} · {{ viewing.start }}–{{ viewing.end }}
          </DialogTitle>
          <DialogDescription>{{ L(base.name) }} · {{ day(viewing.date) }}</DialogDescription>
        </DialogHeader>
        <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt class="text-muted-foreground">{{ t("sc.block.reason") }}</dt>
          <dd>{{ viewing.reason }}</dd>
          <dt class="text-muted-foreground">{{ t("sc.block.sports") }}</dt>
          <dd>{{ viewing.sports.length ? viewing.sports.map(sportName).join(", ") : t("sc.block.allSports") }}</dd>
          <template v-if="viewing.equipment.length">
            <dt class="text-muted-foreground">{{ t("sc.block.equipment") }}</dt>
            <dd>
              <span v-for="u in viewing.equipment" :key="u.poolId" class="mr-2">
                {{ t(`equip.${dbs.db.pools.find((p) => p.id === u.poolId)?.kind}`) }} × {{ u.qty }}
              </span>
            </dd>
          </template>
          <dt class="text-muted-foreground">{{ t("sc.block.by") }}</dt>
          <dd>{{ createdBy }}</dd>
        </dl>
      </template>

      <!-- create -->
      <template v-else>
        <DialogHeader>
          <DialogTitle>{{ t("sc.block.title") }}</DialogTitle>
          <DialogDescription>{{ t("sc.block.hint") }}</DialogDescription>
        </DialogHeader>
        <form class="grid gap-3" @submit.prevent="save">
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div class="col-span-2 space-y-1.5 sm:col-span-1">
              <Label for="bl-date">{{ t("common.date") }}</Label>
              <Input id="bl-date" v-model="f.date" type="date" />
            </div>
            <div class="space-y-1.5">
              <Label>{{ t("common.from") }}</Label>
              <Select v-model="f.start">
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem v-for="x in times.slice(0, -1)" :key="x" :value="x">{{ x }}</SelectItem></SelectContent>
              </Select>
            </div>
            <div class="space-y-1.5">
              <Label>{{ t("common.to") }}</Label>
              <Select v-model="f.end">
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem v-for="x in times.slice(1)" :key="x" :value="x">{{ x }}</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("sc.block.sports") }} <span class="text-muted-foreground">({{ t("sc.block.sportsHint") }})</span></Label>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="s in sports"
                :key="s.id"
                type="button"
                :class="cn('rounded-full border px-2.5 py-1 text-xs transition-colors', f.sports.includes(s.id) ? 'border-destructive bg-destructive/10 font-semibold text-destructive' : 'hover:bg-accent')"
                @click="toggle(s.id)"
              >
                {{ L(s.name) }}
              </button>
            </div>
          </div>
          <div class="space-y-1.5">
            <Label for="bl-reason">{{ t("sc.block.reason") }} *</Label>
            <Textarea id="bl-reason" v-model="f.reason" rows="2" :placeholder="t('sc.block.reasonPh')" />
          </div>
          <p v-if="errorText && f.reason.trim()" class="text-xs text-destructive">{{ errorText }}</p>
        </form>
      </template>

      <!-- affected bookings -->
      <div v-if="affected.length" class="space-y-1.5">
        <p class="flex items-center gap-1.5 text-sm font-semibold text-warning-foreground">
          <TriangleAlert class="size-4 text-warning" />{{ t("sc.block.affected", { n: affected.length }) }}
        </p>
        <ul class="max-h-48 divide-y overflow-y-auto rounded-md border text-sm">
          <li v-for="b in affected" :key="b.id">
            <button type="button" class="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-accent" @click="openBooking(b.id)">
              <span class="tabular-nums text-muted-foreground">{{ b.start }}</span>
              <span class="font-medium">{{ sportName(b.sportId) }}</span>
              <span class="truncate">{{ clientName(dbs.db, b.clientId) }}</span>
              <span class="ml-auto shrink-0 text-xs text-muted-foreground">{{ b.code }}</span>
            </button>
          </li>
        </ul>
        <p class="text-xs text-muted-foreground">{{ t("sc.block.affectedHint") }}</p>
      </div>

      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t("common.close") }}</Button>
        <Button v-if="viewing && viewing.kind === 'block' && canManage" variant="destructive" @click="remove">{{ t("sc.block.remove") }}</Button>
        <Button v-if="!viewing" :disabled="!valid.ok" @click="save">{{ t("sc.block.save") }}</Button>
      </DialogFooter>
    </DialogScrollContent>
  </Dialog>
</template>
