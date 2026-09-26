<!-- app/components/staff/booking/SessionActions.vue -->
<!-- Actions on a whole session: complete, transfer to a free colleague who teaches the sport, and the
     weather actions (reception/manager only): cancel with full credit, change sport, unlock rebooking. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { CheckCheck, CloudRain, UserRoundCog } from "lucide-vue-next"
import type { Session, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { completeSession, transferSession, weatherAction } from "@/lib/domain/bookings"
import { canWorkSession, seesMoney, sessionBookings, transferCandidates } from "@/lib/domain/schedule"
import { minutesUntil } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const props = withDefaults(defineProps<{ session: Session; size?: "xs" | "sm" }>(), { size: "sm" })
const emit = defineEmits<{ changed: [] }>()

const dbs = useDb()
const me = useSession()
const run = useRun()
const { t, L } = useI18n()

const scheduled = computed(() => props.session.status === "scheduled")
const canWork = computed(() => canWorkSession(me.role, me.instructorId, props.session))
const money = computed(() => seesMoney(me.role))
const started = computed(() => minutesUntil(dbs.db.settings.demoNow, props.session.date, props.session.start) <= 0)
const hasBookings = computed(() => sessionBookings(dbs.db, props.session.id).some((b) => b.status === "booked"))

// complete
const completeOpen = ref(false)
function complete(): void {
  if (run((db, actor) => completeSession(db, actor, props.session.id), "sc.completed")) emit("changed")
}

// transfer
const transferOpen = ref(false)
const target = ref<string | null>(null)
const candidates = computed(() => (transferOpen.value ? transferCandidates(dbs.db, props.session.id) : []))
watch(transferOpen, (o) => o && (target.value = null))
function transfer(): void {
  if (!target.value) return
  const to = target.value
  if (run((db, actor) => transferSession(db, actor, props.session.id, to), "sc.transferred")) {
    transferOpen.value = false
    emit("changed")
  }
}

// weather
type WAction = "cancel_credit" | "change_sport" | "unlock_rebook"
const weatherOpen = ref(false)
const wAction = ref<WAction>("unlock_rebook")
const newSport = ref<SportId | null>(null)
watch(weatherOpen, (o) => {
  if (!o) return
  wAction.value = "unlock_rebook"
  newSport.value = null
})
const sportOptions = computed(() => {
  const inst = dbs.db.instructors.find((i) => i.id === props.session.instructorId)
  return dbs.db.sports.filter((s) => s.lesson && s.id !== props.session.sportId && s.bases.includes(props.session.baseId) && !!inst?.sports.includes(s.id))
})
const W_ACTIONS: WAction[] = ["unlock_rebook", "change_sport", "cancel_credit"]
function weather(): void {
  const a = wAction.value
  if (a === "change_sport" && !newSport.value) return
  const sport = newSport.value ?? undefined
  if (run((db, actor) => weatherAction(db, actor, props.session.id, a, sport), `sc.weather.done.${a}`)) {
    weatherOpen.value = false
    emit("changed")
  }
}
</script>

<template>
  <div v-if="scheduled && (canWork || money)" class="flex flex-wrap gap-1.5">
    <Button v-if="canWork && started" :size="size" variant="outline" @click="completeOpen = true"><CheckCheck />{{ t("sc.act.complete") }}</Button>
    <Button v-if="canWork" :size="size" variant="outline" @click="transferOpen = true"><UserRoundCog />{{ t("sc.act.transfer") }}</Button>
    <Button v-if="money && hasBookings" :size="size" variant="outline" @click="weatherOpen = true"><CloudRain />{{ t("sc.act.weather") }}</Button>

    <AlertDialog v-model:open="completeOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("sc.complete.title") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("sc.complete.text") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction @click="complete">{{ t("sc.act.complete") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>

    <Dialog v-model:open="transferOpen">
      <DialogScrollContent class="max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t("sc.transfer.title") }}</DialogTitle>
          <DialogDescription>{{ t("sc.transfer.hint") }}</DialogDescription>
        </DialogHeader>
        <div v-if="candidates.length" class="grid gap-1.5">
          <button
            v-for="i in candidates"
            :key="i.id"
            type="button"
            :class="cn('flex items-center gap-2 rounded-md border px-3 py-2 text-left text-sm transition-colors', target === i.id ? 'border-primary bg-primary/8' : 'hover:bg-accent')"
            @click="target = i.id"
          >
            <span class="size-2.5 shrink-0 rounded-full" :style="{ background: i.color }" />
            <span class="font-medium">{{ i.name }}</span>
            <span class="ml-auto truncate text-xs text-muted-foreground">{{ i.sports.map((s) => L(dbs.db.sports.find((x) => x.id === s)?.name)).join(", ") }}</span>
          </button>
        </div>
        <p v-else class="rounded-md bg-muted p-3 text-sm text-muted-foreground">{{ t("sc.transfer.none") }}</p>
        <DialogFooter class="gap-2">
          <Button variant="outline" @click="transferOpen = false">{{ t("common.cancel") }}</Button>
          <Button :disabled="!target" @click="transfer">{{ t("sc.act.transfer") }}</Button>
        </DialogFooter>
      </DialogScrollContent>
    </Dialog>

    <Dialog v-model:open="weatherOpen">
      <DialogScrollContent class="max-w-md">
        <DialogHeader>
          <DialogTitle>{{ t("sc.weather.title") }}</DialogTitle>
          <DialogDescription>{{ t("sc.weather.hint") }}</DialogDescription>
        </DialogHeader>
        <div class="grid gap-2">
          <button
            v-for="a in W_ACTIONS"
            :key="a"
            type="button"
            :class="cn('rounded-md border p-3 text-left transition-colors', wAction === a ? 'border-primary bg-primary/8' : 'hover:bg-accent')"
            @click="wAction = a"
          >
            <p class="text-sm font-semibold">{{ t(`sc.weather.${a}`) }}</p>
            <p class="text-xs text-muted-foreground">{{ t(`sc.weather.${a}.hint`) }}</p>
          </button>
          <div v-if="wAction === 'change_sport'" class="space-y-1.5">
            <Label>{{ t("sc.weather.newSport") }}</Label>
            <Select v-model="newSport">
              <SelectTrigger><SelectValue :placeholder="t('sc.weather.pickSport')" /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="s in sportOptions" :key="s.id" :value="s.id">{{ L(s.name) }}</SelectItem>
              </SelectContent>
            </Select>
            <p v-if="!sportOptions.length" class="text-xs text-muted-foreground">{{ t("sc.weather.noSport") }}</p>
          </div>
        </div>
        <DialogFooter class="gap-2">
          <Button variant="outline" @click="weatherOpen = false">{{ t("common.cancel") }}</Button>
          <Button :variant="wAction === 'cancel_credit' ? 'destructive' : 'default'" :disabled="wAction === 'change_sport' && !newSport" @click="weather">{{ t("common.confirm") }}</Button>
        </DialogFooter>
      </DialogScrollContent>
    </Dialog>
  </div>
</template>
