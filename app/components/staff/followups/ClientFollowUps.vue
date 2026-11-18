<!-- app/components/staff/followups/ClientFollowUps.vue -->
<!-- Follow-up tasks of one client, for the client profile: open tasks first, then done; add a new
     one inline; tick to complete. Self-contained (prop `clientId`). -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { ListTodo, Plus, X } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { today } from "@/lib/domain/core"
import { clientFollowUps, followUpBuckets } from "@/lib/domain/followups"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import InfoHint from "@/components/app/InfoHint.vue"
import FollowUpRow from "./FollowUpRow.vue"
import FollowUpQuickAdd from "./FollowUpQuickAdd.vue"

const props = defineProps<{ clientId: string }>()

const dbs = useDb()
const { t } = useI18n()

const buckets = computed(() => followUpBuckets(clientFollowUps(dbs.db, props.clientId), today(dbs.db)))
const open = computed(() => [...buckets.value.overdue, ...buckets.value.today, ...buckets.value.upcoming])
const done = computed(() => buckets.value.done.slice(0, 5))
const adding = ref(false)
</script>

<template>
  <Card class="gap-0 p-4">
    <div class="flex items-center justify-between gap-2">
      <h2 class="flex items-center gap-2 font-semibold">
        <ListTodo class="size-4 text-primary" />{{ t("fu.forClient") }}
        <span v-if="open.length" class="rounded-full bg-primary/10 px-1.5 text-xs font-semibold text-primary tabular-nums">{{ open.length }}</span>
        <InfoHint :text="t('fu.clientHint')" />
      </h2>
      <Button size="sm" variant="outline" @click="adding = !adding">
        <component :is="adding ? X : Plus" />{{ adding ? t("common.cancel") : t("fu.addShort") }}
      </Button>
    </div>
    <div v-if="adding" class="mt-3 rounded-lg border bg-muted/30 p-3">
      <FollowUpQuickAdd :client-id="clientId" id-prefix="cfu" @created="adding = false" />
    </div>
    <p v-if="!open.length && !done.length" class="py-4 text-center text-sm text-muted-foreground">{{ t("fu.clientEmpty") }}</p>
    <div v-else class="mt-1 divide-y">
      <FollowUpRow v-for="f in open" :key="f.id" :item="f" :show-client="false" :show-contact="false" compact />
      <FollowUpRow v-for="f in done" :key="f.id" :item="f" :show-client="false" :show-contact="false" compact />
    </div>
  </Card>
</template>
