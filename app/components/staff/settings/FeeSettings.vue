<!-- app/components/staff/settings/FeeSettings.vue -->
<!-- Fees still open from the interview: instructor choice and rental insurance are temporary
     values; co-working seats and prices are an open item. -->
<script setup lang="ts">
import { computed } from "vue"
import { Card } from "@/components/ui/card"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { setFee, type FeeField } from "@/lib/domain/settings"

const dbs = useDb()
const run = useRun()
const { t } = useI18n()

const rows = computed(() => [
  { field: "instructorChoiceFee" as FeeField, tag: "temporary", suffix: "€" },
  { field: "rentalInsuranceFee" as FeeField, tag: "temporary", suffix: "€" },
  { field: "coworkSeats" as FeeField, tag: "open", suffix: "", integer: true },
  { field: "coworkDayPrice" as FeeField, tag: "open", suffix: "€" },
  { field: "coworkPackPrice" as FeeField, tag: "open", suffix: "€" },
])
function save(field: FeeField, v: number): void {
  run((db, actor) => setFee(db, actor, field, v), "common.saved")
}
</script>

<template>
  <Card class="divide-y p-0">
    <div v-for="r in rows" :key="r.field" class="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <p class="font-medium">{{ t(`settings.fee.${r.field}`) }}</p>
          <StatusPill
            :status="r.tag"
            :label="r.tag === 'temporary' ? t('settings.tagTemporary') : t('settings.tagOpen')"
            :tone="r.tag === 'temporary' ? 'amber' : 'blue'"
          />
        </div>
        <p class="mt-0.5 text-sm text-muted-foreground">{{ t(`settings.feeHelp.${r.field}`) }}</p>
      </div>
      <NumberCell :value="dbs.db.settings[r.field]" :suffix="r.suffix" :integer="!!r.integer" :label="t(`settings.fee.${r.field}`)" @commit="(v) => save(r.field, v)" />
    </div>
  </Card>
</template>
