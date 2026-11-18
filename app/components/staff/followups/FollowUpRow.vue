<!-- app/components/staff/followups/FollowUpRow.vue -->
<!-- One follow-up task: tick to complete / reopen, the client (link to the profile) with the
     WhatsApp / Viber / call buttons, the due date, the assignee and delete (creator or manager). -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CircleCheck, Circle, Trash2, UserRound } from "lucide-vue-next"
import type { FollowUp } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { clientOf, today } from "@/lib/domain/core"
import { canDeleteFollowUp, completeFollowUp, deleteFollowUp, reopenFollowUp } from "@/lib/domain/followups"
import { daysBetween } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import ContactButtons from "@/components/shared/ContactButtons.vue"

const props = withDefaults(defineProps<{ item: FollowUp; showClient?: boolean; showContact?: boolean; compact?: boolean }>(), { showClient: true, showContact: true, compact: false })

const dbs = useDb()
const me = useSession()
const run = useRun()
const { t, dateShort } = useI18n()

const client = computed(() => clientOf(dbs.db, props.item.clientId))
const assignee = computed(() => (props.item.assignedTo ? dbs.db.staff.find((s) => s.id === props.item.assignedTo)?.name : null))
const overdueDays = computed(() => (props.item.done ? 0 : daysBetween(props.item.due, today(dbs.db))))
const canDelete = computed(() => canDeleteFollowUp(me.actor, props.item))

function toggle(): void {
  const id = props.item.id
  if (props.item.done) run((db, actor) => reopenFollowUp(db, actor, id), "fu.reopened")
  else run((db, actor) => completeFollowUp(db, actor, id), "fu.completed")
}
const confirmOpen = ref(false)
function remove(): void {
  const id = props.item.id
  run((db, actor) => deleteFollowUp(db, actor, id), "fu.deleted")
  confirmOpen.value = false
}
</script>

<template>
  <div :class="cn('flex items-start gap-2.5', compact ? 'py-2' : 'py-3')">
    <button
      type="button"
      :class="cn('mt-0.5 shrink-0 rounded-full', item.done ? 'text-success' : 'text-muted-foreground hover:text-primary')"
      :aria-label="item.done ? t('fu.reopen') : t('fu.complete')"
      :title="item.done ? t('fu.reopen') : t('fu.complete')"
      @click="toggle"
    >
      <component :is="item.done ? CircleCheck : Circle" class="size-5" />
    </button>
    <div class="min-w-0 flex-1 space-y-1">
      <p :class="cn('text-sm font-medium break-words', item.done && 'text-muted-foreground line-through')">{{ item.title }}</p>
      <p class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        <NuxtLink v-if="showClient && client" :to="`/staff/clients/${client.id}`" class="font-medium text-foreground hover:text-primary hover:underline">
          {{ client.firstName }} {{ client.lastName }}
        </NuxtLink>
        <span v-if="item.done && item.doneAt">{{ t("fu.doneOn", { date: dateShort(item.doneAt) }) }}</span>
        <span v-else :class="cn(overdueDays > 0 && 'font-semibold text-destructive')">
          {{ overdueDays > 0 ? t("fu.overdueDays", { n: overdueDays }) : t("fu.dueOn", { date: dateShort(item.due) }) }}
        </span>
        <span class="inline-flex items-center gap-0.5"><UserRound class="size-3" />{{ assignee ?? t("fu.unassigned") }}</span>
      </p>
      <ContactButtons
        v-if="showContact && client && !item.done"
        class="pt-1"
        size="xs"
        :phone="client.phone"
        :name="client.firstName"
        :lang="client.lang"
      />
    </div>
    <Button v-if="canDelete" size="icon-sm" variant="ghost" class="shrink-0 text-muted-foreground" :aria-label="t('fu.delete')" @click="confirmOpen = true"><Trash2 /></Button>

    <AlertDialog v-model:open="confirmOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("fu.deleteTitle") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("fu.deleteDesc", { title: item.title }) }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.cancel") }}</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="remove">{{ t("common.delete") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
