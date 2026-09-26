<!-- app/components/site/SiteChoice.vue -->
<!-- A large tappable option card for the booking wizard (base, sport, level, product…). -->
<script setup lang="ts">
import { Check } from "lucide-vue-next"
import { cn } from "@/lib/utils"

const props = defineProps<{ selected?: boolean; disabled?: boolean; class?: string }>()
defineEmits<{ (e: "select"): void }>()
</script>

<template>
  <button
    type="button"
    :disabled="disabled"
    :aria-pressed="selected ? 'true' : 'false'"
    :class="
      cn(
        'group relative flex w-full items-start gap-3 rounded-xl border bg-card p-4 text-left transition',
        'hover:border-primary/60 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:shadow-none',
        selected ? 'border-primary bg-primary/5 ring-1 ring-primary' : '',
        props.class,
      )
    "
    @click="$emit('select')"
  >
    <slot />
    <span
      v-if="selected"
      class="absolute right-3 top-3 flex size-5 items-center justify-center rounded-full bg-primary text-primary-foreground"
    >
      <Check class="size-3.5" />
    </span>
  </button>
</template>
