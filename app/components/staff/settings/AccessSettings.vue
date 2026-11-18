<!-- app/components/staff/settings/AccessSettings.vue -->
<!-- Instructor access: what instructors may do themselves. Enforced in the domain (move, transfer,
     set levels, report outcome); reception and the manager are never restricted. -->
<script setup lang="ts">
import { computed } from "vue"
import { Card } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { ACCESS_KEYS, type AccessKey } from "@/lib/domain/access"
import { instructorAccessOf, setInstructorAccess } from "@/lib/domain/settings2"

const dbs = useDb()
const run = useRun()
const { t } = useI18n()

const access = computed(() => instructorAccessOf(dbs.db))
function toggle(k: AccessKey, on: boolean): void {
  run((db, actor) => setInstructorAccess(db, actor, k, on), "common.saved")
}
</script>

<template>
  <Card class="divide-y p-0">
    <div class="p-4">
      <h3 class="font-semibold">{{ t("settings2.access") }}</h3>
      <p class="mt-1 text-sm text-muted-foreground">{{ t("settings2.accessHelp") }}</p>
    </div>
    <label v-for="k in ACCESS_KEYS" :key="k" class="flex items-center justify-between gap-4 p-4">
      <span class="min-w-0">
        <span class="block font-medium">{{ t(`settings2.ac.${k}`) }}</span>
        <span class="block text-sm text-muted-foreground">{{ t(`settings2.acHelp.${k}`) }}</span>
      </span>
      <Switch :model-value="access[k]" @update:model-value="(v: boolean) => toggle(k, v)" />
    </label>
  </Card>
</template>
