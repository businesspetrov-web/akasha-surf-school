<!-- app/components/staff/booking/MoveBookingDialog.vue -->
<!-- Move one lesson booking: pick a date and (optionally) an instructor, then one of the free starts
     that findSlots offers (staff mode — past hours and closed online booking do not apply). -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { ArrowRight } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { findSlots, instructorsFor } from "@/lib/domain/availability"
import { moveBooking } from "@/lib/domain/bookings"
import { addDays } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ bookingId: string | null }>()
const emit = defineEmits<{ done: [] }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L, day } = useI18n()

const booking = computed(() => dbs.db.bookings.find((b) => b.id === props.bookingId))
const sess = computed(() => (booking.value?.sessionId ? dbs.db.sessions.find((s) => s.id === booking.value!.sessionId) : undefined))
const date = ref("")
const instructorId = ref("auto")
const start = ref<string | null>(null)

watch(open, (o) => {
  const b = booking.value
  if (!o || !b) return
  date.value = b.date
  start.value = null
  if (session.role === "instructor") instructorId.value = session.instructorId ?? "auto"
  else instructorId.value = b.instructorChosen && sess.value ? sess.value.instructorId : "auto"
})
watch([date, instructorId], () => (start.value = null))

const instructors = computed(() => (booking.value ? instructorsFor(dbs.db, booking.value.baseId, booking.value.sportId) : []))
const slots = computed(() => {
  const b = booking.value
  if (!b || !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) return []
  return findSlots(dbs.db, {
    baseId: b.baseId,
    sportId: b.sportId,
    level: b.level,
    type: sess.value?.type ?? "individual",
    seats: b.seats,
    date: date.value,
    instructorId: instructorId.value === "auto" ? null : instructorId.value,
    excludeBookingId: b.id,
    staff: true,
  })
})
function isCurrent(s: string): boolean {
  const b = booking.value
  return !!b && b.date === date.value && b.start === s && (instructorId.value === "auto" || sess.value?.instructorId === instructorId.value)
}
const insName = (id: string | null): string => dbs.db.instructors.find((i) => i.id === id)?.name ?? "—"

function submit(): void {
  const b = booking.value
  if (!b || !start.value) return
  const to = { date: date.value, start: start.value, instructorId: instructorId.value === "auto" ? null : instructorId.value }
  if (run((db, actor) => moveBooking(db, actor, b.id, to), "sc.moved")) {
    open.value = false
    emit("done")
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-xl">
      <DialogHeader>
        <DialogTitle>{{ t("sc.move.title") }}</DialogTitle>
        <DialogDescription v-if="booking">
          {{ booking.code }} · {{ L(dbs.db.sports.find((s) => s.id === booking!.sportId)?.name) }} · {{ day(booking.date) }} {{ booking.start }} · {{ insName(sess?.instructorId ?? null) }}
        </DialogDescription>
      </DialogHeader>
      <div v-if="booking" class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1.5">
          <Label for="mv-date">{{ t("common.date") }}</Label>
          <div class="flex gap-1">
            <Button type="button" variant="outline" size="icon-lg" :aria-label="t('common.back')" @click="date = addDays(date, -1)">‹</Button>
            <Input id="mv-date" v-model="date" type="date" />
            <Button type="button" variant="outline" size="icon-lg" :aria-label="t('common.next')" @click="date = addDays(date, 1)">›</Button>
          </div>
        </div>
        <div class="space-y-1.5">
          <Label>{{ t("common.instructor") }}</Label>
          <Select v-model="instructorId">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{{ t("sc.book.instructorAuto") }}</SelectItem>
              <SelectItem v-for="i in instructors" :key="i.id" :value="i.id">{{ i.name }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="sm:col-span-2">
          <p class="mb-1.5 text-sm font-medium">{{ t("sc.move.pickStart") }}</p>
          <div class="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
            <button
              v-for="s in slots"
              :key="s.start"
              type="button"
              :disabled="!s.available || isCurrent(s.start)"
              :title="s.available ? insName(s.instructorId) : t(s.reason ?? 'avail.unavailable')"
              :class="
                cn(
                  'rounded-md border px-2 py-1.5 text-center text-sm tabular-nums transition-colors',
                  start === s.start ? 'border-primary bg-primary text-primary-foreground' : s.available ? 'hover:border-primary hover:bg-primary/5' : 'cursor-not-allowed bg-muted/60 text-muted-foreground line-through',
                  isCurrent(s.start) && 'no-underline ring-2 ring-info/40',
                )
              "
              @click="start = s.start"
            >
              {{ s.start }}
              <span v-if="s.available && instructorId === 'auto'" class="block truncate text-[10px] opacity-80">{{ insName(s.instructorId).split(" ")[0] }}</span>
            </button>
          </div>
          <p v-if="slots.length && !slots.some((s) => s.available)" class="mt-2 text-xs text-muted-foreground">{{ t("sc.move.noneFree") }}</p>
        </div>
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button :disabled="!start" @click="submit">
          {{ t("sc.move.submit") }}<template v-if="start"> <ArrowRight class="size-3.5" /> {{ start }}</template>
        </Button>
      </DialogFooter>
    </DialogScrollContent>
  </Dialog>
</template>
