<!-- app/components/site/SiteStepShell.vue -->
<!-- Frame of one wizard step: progress bar, back link, title, content and a sticky action bar
     (thumb-reachable on a phone). -->
<script setup lang="ts">
import { ChevronLeft } from "lucide-vue-next"
import { useI18n } from "@/composables/useI18n"

defineProps<{ index: number; count: number; title: string; hint?: string; canBack?: boolean }>()
defineEmits<{ (e: "back"): void }>()
const { t } = useI18n()
</script>

<template>
  <section class="space-y-5">
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-3 text-xs font-medium text-muted-foreground">
        <button
          v-if="canBack"
          type="button"
          class="-ml-1 inline-flex items-center gap-0.5 rounded-md px-1 py-1 hover:text-foreground"
          @click="$emit('back')"
        >
          <ChevronLeft class="size-4" />{{ t("common.back") }}
        </button>
        <span v-else />
        <span>{{ t("wiz.stepOf", { n: index + 1, total: count }) }}</span>
      </div>
      <div class="h-1.5 overflow-hidden rounded-full bg-muted">
        <div class="h-full rounded-full bg-gradient-to-r from-brand-teal to-brand-indigo transition-all duration-300" :style="{ width: `${((index + 1) / count) * 100}%` }" />
      </div>
      <div>
        <h2 class="text-xl font-bold tracking-tight sm:text-2xl">{{ title }}</h2>
        <p v-if="hint" class="mt-1 text-sm text-muted-foreground">{{ hint }}</p>
      </div>
    </div>

    <slot />

    <div v-if="$slots.actions" class="sticky bottom-0 z-10 -mx-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none">
      <slot name="actions" />
    </div>
  </section>
</template>
