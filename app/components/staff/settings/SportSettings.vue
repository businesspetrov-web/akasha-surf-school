<!-- app/components/staff/settings/SportSettings.vue -->
<!-- Sports & levels: per sport the bases it runs at, lesson duration, group size, lesson / rental /
     multisport / kids flags. Level names are fixed (beginner, intermediate, advanced). Switching a
     sport off at a base is refused while future bookings exist there — the toast says how many. -->
<script setup lang="ts">
import type { BaseId, Sport } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Switch } from "@/components/ui/switch"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { updateSport, type SportPatch } from "@/lib/domain/settings2"

const dbs = useDb()
const run = useRun()
const { t, L } = useI18n()

const FLAGS = ["lesson", "rental", "multisport", "kidsFriendly"] as const

function save(s: Sport, patch: SportPatch): void {
  run((db, actor) => {
    const r = updateSport(db, actor, s.id, patch)
    // the refusal names the base by id — show its name in the UI language
    if (!r.ok && r.params?.base) r.params.base = baseName(String(r.params.base))
    return r
  }, "common.saved")
}
function toggleBase(s: Sport, baseId: BaseId, on: boolean): void {
  save(s, { bases: on ? [...s.bases, baseId] : s.bases.filter((b) => b !== baseId) })
}
const baseName = (id: string): string => L(dbs.db.bases.find((b) => b.id === id)?.name)
</script>

<template>
  <div class="space-y-3">
    <p class="text-sm text-muted-foreground">{{ t("settings2.sportsIntro") }}</p>
    <div class="grid grid-cols-1 gap-3 xl:grid-cols-2">
      <Card v-for="s in dbs.db.sports" :key="s.id" class="space-y-4 p-4">
        <div class="flex items-center gap-2">
          <AppIcon :name="s.icon" class="size-4 text-primary" />
          <h3 class="font-semibold">{{ L(s.name) }}</h3>
        </div>

        <div>
          <p class="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{{ t("settings2.bases") }}</p>
          <div class="flex flex-wrap gap-4">
            <label v-for="b in dbs.db.bases" :key="b.id" class="flex items-center gap-2 text-sm">
              <Checkbox :model-value="s.bases.includes(b.id)" @update:model-value="(v) => toggleBase(s, b.id, v === true)" />
              {{ baseName(b.id) }}
            </label>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-1 text-sm">
            <span class="block text-xs text-muted-foreground">{{ t("settings2.duration") }}</span>
            <NumberCell :value="s.durationMin" :integer="true" :step="15" :min="15" suffix="min" :label="t('settings2.duration')" @commit="(v) => save(s, { durationMin: v })" />
          </label>
          <label class="space-y-1 text-sm">
            <span class="block text-xs text-muted-foreground">{{ t("settings2.groupMax") }}</span>
            <NumberCell :value="s.groupMax" :integer="true" :min="1" :label="t('settings2.groupMax')" @commit="(v) => save(s, { groupMax: v })" />
          </label>
        </div>

        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label v-for="f in FLAGS" :key="f" class="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm">
            {{ t(`settings2.flag.${f}`) }}
            <Switch :model-value="s[f]" @update:model-value="(v: boolean) => save(s, { [f]: v })" />
          </label>
        </div>

        <p class="text-xs text-muted-foreground">
          {{ t("settings2.levelsFixed") }}: {{ t("level.beginner") }} · {{ t("level.intermediate") }} · {{ t("level.advanced") }}
        </p>
      </Card>
    </div>
  </div>
</template>
