<!-- app/components/staff/settings/SeasonSettings.vue -->
<!-- Season dates, the manual online-booking switch and the free cancellation window. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Globe, Lock } from "lucide-vue-next"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { setCancelHours, setOnlineBookingOpen, setSeason } from "@/lib/domain/settings"
import { cn } from "@/lib/utils"

const dbs = useDb()
const run = useRun()
const { t, dateShort } = useI18n()
const s = computed(() => dbs.db.settings)

const start = ref(s.value.seasonStart)
const end = ref(s.value.seasonEnd)
watch(
  () => [s.value.seasonStart, s.value.seasonEnd],
  ([a, b]) => {
    start.value = a!
    end.value = b!
  },
)
const seasonDirty = computed(() => start.value !== s.value.seasonStart || end.value !== s.value.seasonEnd)
const seasonValid = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(start.value) && /^\d{4}-\d{2}-\d{2}$/.test(end.value) && end.value > start.value)

function toggleOnline(v: boolean): void {
  run((db, actor) => setOnlineBookingOpen(db, actor, v), v ? "settings.onlineOpened" : "settings.onlineClosed")
}
function saveSeason(): void {
  run((db, actor) => setSeason(db, actor, start.value, end.value), "common.saved")
}
function saveCancel(n: number): void {
  run((db, actor) => setCancelHours(db, actor, n), "common.saved")
}
</script>

<template>
  <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
    <Card :class="cn('p-5 lg:col-span-2', s.onlineBookingOpen ? 'border-success/40' : 'border-warning/50')">
      <div class="flex items-start gap-4">
        <div :class="cn('flex size-10 shrink-0 items-center justify-center rounded-lg', s.onlineBookingOpen ? 'bg-success/12 text-success' : 'bg-warning/15 text-warning-foreground')">
          <component :is="s.onlineBookingOpen ? Globe : Lock" class="size-5" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <Label for="online-switch" class="text-base font-semibold">{{ t("settings.onlineBooking") }}</Label>
            <div class="flex items-center gap-2">
              <span class="text-sm font-medium">{{ s.onlineBookingOpen ? t("settings.open") : t("settings.closed") }}</span>
              <Switch id="online-switch" :model-value="s.onlineBookingOpen" @update:model-value="toggleOnline" />
            </div>
          </div>
          <p class="mt-1 text-sm text-muted-foreground">{{ t("settings.onlineBookingHelp") }}</p>
        </div>
      </div>
    </Card>

    <Card class="p-5">
      <h3 class="font-semibold">{{ t("settings.season") }}</h3>
      <p class="mt-1 text-sm text-muted-foreground">{{ t("settings.seasonHelp", { from: dateShort(s.seasonStart), to: dateShort(s.seasonEnd) }) }}</p>
      <div class="mt-4 grid grid-cols-2 gap-3">
        <div class="space-y-1.5">
          <Label for="season-start">{{ t("settings.seasonStart") }}</Label>
          <Input id="season-start" v-model="start" type="date" />
        </div>
        <div class="space-y-1.5">
          <Label for="season-end">{{ t("settings.seasonEnd") }}</Label>
          <Input id="season-end" v-model="end" type="date" />
        </div>
      </div>
      <p v-if="!seasonValid" class="mt-2 text-sm text-destructive">{{ t("settings.seasonOrder") }}</p>
      <Button class="mt-4" :disabled="!seasonDirty || !seasonValid" @click="saveSeason">{{ t("common.save") }}</Button>
    </Card>

    <Card class="p-5">
      <h3 class="font-semibold">{{ t("settings.cancelHours") }}</h3>
      <p class="mt-1 text-sm text-muted-foreground">{{ t("settings.cancelHoursHelp") }}</p>
      <div class="mt-4 flex items-center gap-2">
        <NumberCell :value="s.cancelHours" integer :label="t('settings.cancelHours')" @commit="saveCancel" />
        <span class="text-sm text-muted-foreground">{{ t("common.hours") }}</span>
      </div>
    </Card>
  </div>
</template>
