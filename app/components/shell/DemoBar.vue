<!-- app/components/shell/DemoBar.vue -->
<!-- Thin strip on top of every page: this is a demo, the demo clock (rules like "24h before" are
     evaluated against it), and a reset button. -->
<script setup lang="ts">
import { ref } from "vue"
import { Clock, FlaskConical, RotateCcw } from "lucide-vue-next"
import { toast } from "vue-sonner"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"

const dbs = useDb()
const { t, day } = useI18n()
const draft = ref(dbs.db.settings.demoNow)

function applyClock(): void {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(draft.value)) {
    toast.error("YYYY-MM-DDTHH:MM")
    return
  }
  dbs.db.settings.demoNow = draft.value
  toast.success(t("common.saved"))
}
function reset(): void {
  dbs.reset()
  draft.value = dbs.db.settings.demoNow
  toast.success(t("app.resetDone"))
}
</script>

<template>
  <div class="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-brand-indigo px-3 py-1.5 text-[11px] text-white/85 print:hidden">
    <span class="inline-flex items-center gap-1.5"><FlaskConical class="size-3.5 text-brand-sun" />{{ t("app.demoBanner") }}</span>
    <Popover>
      <PopoverTrigger as-child>
        <button type="button" class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-brand-sun hover:bg-white/10">
          <Clock class="size-3.5" />{{ t("app.demoClock") }}: {{ day(dbs.db.settings.demoNow) }} {{ dbs.db.settings.demoNow.slice(11, 16) }}
        </button>
      </PopoverTrigger>
      <PopoverContent class="w-72 space-y-2">
        <p class="text-xs text-muted-foreground">{{ t("shell.clockHelp") }}</p>
        <Input v-model="draft" type="datetime-local" />
        <Button size="sm" class="w-full" @click="applyClock">{{ t("common.save") }}</Button>
      </PopoverContent>
    </Popover>
    <button type="button" class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-white/10" @click="reset">
      <RotateCcw class="size-3.5" />{{ t("app.resetDemo") }}
    </button>
  </div>
</template>
