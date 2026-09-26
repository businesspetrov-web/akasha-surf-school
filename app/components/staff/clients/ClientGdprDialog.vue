<!-- app/components/staff/clients/ClientGdprDialog.vue -->
<!-- GDPR deletion: the profile (and its children) is anonymised at once when nothing is owed; with a
     debt only the manager can delete, and the client is told. Waivers are kept for 5 years. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { TriangleAlert } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { childrenOf, gdprDelete } from "@/lib/domain/clients"
import { balanceOf } from "@/lib/domain/tab"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ clientId: string }>()

const dbs = useDb()
const me = useSession()
const run = useRun()
const router = useRouter()
const { t, eur } = useI18n()

const c = computed(() => dbs.db.clients.find((x) => x.id === props.clientId))
const due = computed(() => balanceOf(dbs.db, props.clientId).due)
const kids = computed(() => childrenOf(dbs.db, props.clientId))
const managerOnly = computed(() => due.value > 0 && me.role !== "manager")
const typed = ref("")
watch(open, (o) => o && (typed.value = ""))
const word = computed(() => t("sc.gdpr.word"))
const ok = computed(() => typed.value.trim().toUpperCase() === word.value.toUpperCase() && !managerOnly.value)

function submit(): void {
  if (!ok.value) return
  if (run((db, actor) => gdprDelete(db, actor, props.clientId), "sc.gdpr.done")) {
    open.value = false
    router.push("/staff/clients")
  }
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogScrollContent class="max-w-md">
      <DialogHeader>
        <DialogTitle>{{ t("sc.gdpr.title") }}</DialogTitle>
        <DialogDescription v-if="c">{{ c.firstName }} {{ c.lastName }} · {{ c.email || c.phone }}</DialogDescription>
      </DialogHeader>
      <div class="space-y-3 text-sm">
        <p>{{ t("sc.gdpr.text") }}</p>
        <p v-if="kids.length" class="rounded-md bg-muted p-2">{{ t("sc.gdpr.kids", { names: kids.map((k) => k.firstName).join(", ") }) }}</p>
        <div v-if="due > 0" class="flex gap-2 rounded-md border border-destructive/30 bg-destructive/8 p-3 text-destructive">
          <TriangleAlert class="mt-0.5 size-4 shrink-0" />
          <p>{{ managerOnly ? t("gdpr.hasDebt", { due: due.toFixed(2) }) : t("sc.gdpr.debtManager", { due: eur(due) }) }}</p>
        </div>
        <div v-if="!managerOnly" class="space-y-1.5">
          <Label for="gd-word">{{ t("sc.gdpr.typeWord", { word }) }}</Label>
          <Input id="gd-word" v-model="typed" autocomplete="off" />
        </div>
      </div>
      <DialogFooter class="gap-2">
        <Button variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
        <Button variant="destructive" :disabled="!ok" @click="submit">{{ t("sc.gdpr.submit") }}</Button>
      </DialogFooter>
    </DialogScrollContent>
  </Dialog>
</template>
