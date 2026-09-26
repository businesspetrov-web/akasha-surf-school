<!-- app/components/staff/settings/GeneralSettings.vue -->
<!-- Client visibility of instructor transfers, expense categories, the demo clock and demo reset. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Clock, Plus, RotateCcw, X } from "lucide-vue-next"
import { toast } from "vue-sonner"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { addExpenseCategory, removeExpenseCategory, setDemoNow, setShowTransferToClient } from "@/lib/domain/settings"

const props = withDefaults(defineProps<{ section?: "visibility" | "categories" | "demo" | "all" }>(), { section: "all" })
const dbs = useDb()
const run = useRun()
const { t, day } = useI18n()
const s = computed(() => dbs.db.settings)
const show = (k: string): boolean => props.section === "all" || props.section === k

const newCat = ref("")
const catValid = computed(() => newCat.value.trim().length > 0 && !s.value.expenseCategories.some((c) => c.toLowerCase() === newCat.value.trim().toLowerCase()))
function addCat(): void {
  if (!catValid.value) return
  if (run((db, actor) => addExpenseCategory(db, actor, newCat.value), "common.saved")) newCat.value = ""
}
function removeCat(c: string): void {
  run((db, actor) => removeExpenseCategory(db, actor, c), "common.saved")
}

const clock = ref(s.value.demoNow)
watch(
  () => s.value.demoNow,
  (v) => (clock.value = v),
)
const clockValid = computed(() => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clock.value))
function saveClock(): void {
  run((db, actor) => setDemoNow(db, actor, clock.value), "common.saved")
}
const confirmReset = ref(false)
function reset(): void {
  dbs.reset()
  confirmReset.value = false
  toast.success(t("app.resetDone"))
}
</script>

<template>
  <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
    <Card v-if="show('visibility')" class="p-5">
      <div class="flex items-start justify-between gap-4">
        <div>
          <Label for="transfer-switch" class="text-base font-semibold">{{ t("settings.transferVisible") }}</Label>
          <p class="mt-1 text-sm text-muted-foreground">{{ t("settings.transferVisibleHelp") }}</p>
        </div>
        <Switch
          id="transfer-switch"
          :model-value="s.showTransferToClient"
          @update:model-value="(v: boolean) => run((db, actor) => setShowTransferToClient(db, actor, v), 'common.saved')"
        />
      </div>
    </Card>

    <Card v-if="show('categories')" class="p-5">
      <h3 class="font-semibold">{{ t("settings.expenseCategories") }}</h3>
      <p class="mt-1 text-sm text-muted-foreground">{{ t("settings.expenseCategoriesHelp") }}</p>
      <div class="mt-3 flex flex-wrap gap-1.5">
        <span v-for="c in s.expenseCategories" :key="c" class="inline-flex items-center gap-1 rounded-full border bg-muted/50 py-1 pl-3 pr-1 text-xs">
          {{ c }}
          <button type="button" class="rounded-full p-0.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" :aria-label="`${t('common.delete')} ${c}`" @click="removeCat(c)">
            <X class="size-3" />
          </button>
        </span>
      </div>
      <form class="mt-3 flex gap-2" @submit.prevent="addCat">
        <Input v-model="newCat" maxlength="40" :placeholder="t('settings.newCategory')" />
        <Button type="submit" :disabled="!catValid"><Plus class="size-4" />{{ t("common.add") }}</Button>
      </form>
    </Card>

    <Card v-if="show('demo')" class="p-5">
      <h3 class="flex items-center gap-2 font-semibold"><Clock class="size-4 text-primary" />{{ t("app.demoClock") }}</h3>
      <p class="mt-1 text-sm text-muted-foreground">{{ t("settings.clockHelp", { now: `${day(s.demoNow)} ${s.demoNow.slice(11, 16)}` }) }}</p>
      <form class="mt-3 flex flex-wrap gap-2" @submit.prevent="saveClock">
        <Input v-model="clock" type="datetime-local" class="w-auto flex-1" :aria-label="t('app.demoClock')" />
        <Button type="submit" :disabled="!clockValid || clock === s.demoNow">{{ t("common.save") }}</Button>
      </form>
    </Card>

    <Card v-if="show('demo')" class="border-destructive/30 p-5">
      <h3 class="flex items-center gap-2 font-semibold"><RotateCcw class="size-4 text-destructive" />{{ t("app.resetDemo") }}</h3>
      <p class="mt-1 text-sm text-muted-foreground">{{ t("settings.resetHelp") }}</p>
      <Button variant="outline" class="mt-3 border-destructive/40 text-destructive hover:bg-destructive/10" @click="confirmReset = true">{{ t("app.resetDemo") }}</Button>
    </Card>

    <AlertDialog :open="confirmReset" @update:open="confirmReset = $event">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ t("settings.resetConfirmTitle") }}</AlertDialogTitle>
          <AlertDialogDescription>{{ t("settings.resetHelp") }}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{{ t("common.back") }}</AlertDialogCancel>
          <AlertDialogAction class="bg-destructive text-white hover:bg-destructive/90" @click="reset">{{ t("app.resetDemo") }}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>
