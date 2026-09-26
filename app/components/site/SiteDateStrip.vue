<!-- app/components/site/SiteDateStrip.vue -->
<!-- Horizontally scrollable day picker (the next 14 bookable days). -->
<script setup lang="ts">
import { cn } from "@/lib/utils"
import { useI18n } from "@/composables/useI18n"

defineProps<{ dates: string[]; modelValue: string | null; isDisabled?: (d: string) => boolean }>()
defineEmits<{ (e: "update:modelValue", v: string): void }>()
const { day } = useI18n()
</script>

<template>
  <div class="-mx-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
    <div class="flex gap-2">
      <button
        v-for="d in dates"
        :key="d"
        type="button"
        :disabled="isDisabled?.(d)"
        :class="
          cn(
            'flex w-16 shrink-0 flex-col items-center rounded-xl border bg-card px-2 py-2.5 transition',
            'hover:border-primary/60 disabled:cursor-not-allowed disabled:opacity-40',
            modelValue === d ? 'border-primary bg-primary text-primary-foreground shadow-sm hover:border-primary' : '',
          )
        "
        @click="$emit('update:modelValue', d)"
      >
        <span class="text-[11px] font-medium uppercase opacity-80">{{ day(d, { weekday: "short" }) }}</span>
        <span class="text-xl font-bold leading-tight">{{ Number(d.slice(8, 10)) }}</span>
        <span class="text-[11px] opacity-80">{{ day(d, { month: "short" }) }}</span>
      </button>
    </div>
  </div>
</template>
