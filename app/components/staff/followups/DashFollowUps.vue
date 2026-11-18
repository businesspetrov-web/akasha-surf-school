<!-- app/components/staff/followups/DashFollowUps.vue -->
<!-- Dashboard widget: the logged-in staff user's follow-ups that are overdue or due today, with a
     link to /staff/followups. Renders nothing for instructors (they have no follow-up page). -->
<script setup lang="ts">
import { computed } from "vue"
import { ArrowRight, ListTodo } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { today } from "@/lib/domain/core"
import { followUpsDue } from "@/lib/domain/followups"
import { Card } from "@/components/ui/card"
import InfoHint from "@/components/app/InfoHint.vue"
import FollowUpRow from "./FollowUpRow.vue"

const dbs = useDb()
const me = useSession()
const { t } = useI18n()

const visible = computed(() => me.role === "manager" || me.role === "reception")
const items = computed(() => (me.staffUser ? followUpsDue(dbs.db, today(dbs.db), me.staffUser.id) : []))
const shown = computed(() => items.value.slice(0, 6))
</script>

<template>
  <Card v-if="visible" class="gap-0 p-4">
    <div class="flex items-center justify-between gap-2">
      <h2 class="flex items-center gap-2 font-semibold">
        <ListTodo class="size-4 text-primary" />{{ t("fu.dashTitle") }}
        <span v-if="items.length" class="rounded-full bg-destructive/10 px-1.5 text-xs font-semibold text-destructive tabular-nums">{{ items.length }}</span>
        <InfoHint :text="t('fu.dashHint')" />
      </h2>
      <NuxtLink to="/staff/followups" class="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
        {{ t("fu.dashAll") }}<ArrowRight class="size-3" />
      </NuxtLink>
    </div>
    <p v-if="!items.length" class="py-4 text-center text-sm text-muted-foreground">{{ t("fu.dashEmpty") }}</p>
    <div v-else class="mt-1 divide-y">
      <FollowUpRow v-for="f in shown" :key="f.id" :item="f" compact />
    </div>
  </Card>
</template>
