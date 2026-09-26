<!-- app/components/site/SiteCounter.vue -->
<!-- Big-thumb − / + counter (participants, boards, hours). -->
<script setup lang="ts">
import { Minus, Plus } from "lucide-vue-next"

const props = defineProps<{ modelValue: number; min: number; max: number; label?: string }>()
const emit = defineEmits<{ (e: "update:modelValue", v: number): void }>()
function set(v: number): void {
  emit("update:modelValue", Math.min(props.max, Math.max(props.min, v)))
}
</script>

<template>
  <div class="inline-flex items-center gap-1 rounded-xl border bg-card p-1" role="group" :aria-label="label">
    <button
      type="button"
      class="flex size-10 items-center justify-center rounded-lg text-foreground transition hover:bg-muted disabled:opacity-30"
      :disabled="modelValue <= min"
      aria-label="−"
      @click="set(modelValue - 1)"
    >
      <Minus class="size-4" />
    </button>
    <span class="min-w-10 text-center text-lg font-bold tabular-nums">{{ modelValue }}</span>
    <button
      type="button"
      class="flex size-10 items-center justify-center rounded-lg text-foreground transition hover:bg-muted disabled:opacity-30"
      :disabled="modelValue >= max"
      aria-label="+"
      @click="set(modelValue + 1)"
    >
      <Plus class="size-4" />
    </button>
  </div>
</template>
