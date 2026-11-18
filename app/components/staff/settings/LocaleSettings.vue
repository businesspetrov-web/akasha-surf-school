<!-- app/components/staff/settings/LocaleSettings.vue -->
<!-- Default language for new clients / visitors and the school's time zone. In the prototype the
     time zone is display only: all times are shown as Bulgarian local time. -->
<script setup lang="ts">
import type { Lang } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { setDefaultLang, setTimeZone, TIME_ZONES } from "@/lib/domain/settings2"

const dbs = useDb()
const run = useRun()
const { t } = useI18n()

function saveLang(v: unknown): void {
  run((db, actor) => setDefaultLang(db, actor, v as Lang), "common.saved")
}
function saveTz(v: unknown): void {
  run((db, actor) => setTimeZone(db, actor, String(v)), "common.saved")
}
</script>

<template>
  <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
    <Card class="space-y-3 p-5">
      <div>
        <h3 class="font-semibold">{{ t("settings2.defaultLang") }}</h3>
        <p class="mt-1 text-sm text-muted-foreground">{{ t("settings2.defaultLangHelp") }}</p>
      </div>
      <Select :model-value="dbs.db.settings.defaultLang ?? 'bg'" @update:model-value="saveLang">
        <SelectTrigger class="w-full sm:w-60" :aria-label="t('settings2.defaultLang')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="bg">Български</SelectItem>
          <SelectItem value="en">English</SelectItem>
        </SelectContent>
      </Select>
    </Card>

    <Card class="space-y-3 p-5">
      <div>
        <h3 class="font-semibold">{{ t("settings2.timeZone") }}</h3>
        <p class="mt-1 text-sm text-muted-foreground">{{ t("settings2.timeZoneHelp") }}</p>
      </div>
      <Select :model-value="dbs.db.settings.timeZone ?? 'Europe/Sofia'" @update:model-value="saveTz">
        <SelectTrigger class="w-full sm:w-60" :aria-label="t('settings2.timeZone')"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem v-for="tz in TIME_ZONES" :key="tz" :value="tz">{{ tz }}</SelectItem>
        </SelectContent>
      </Select>
      <p class="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{{ t("settings2.timeZoneDisplayOnly") }}</p>
    </Card>
  </div>
</template>
