<!-- app/components/staff/settings/NumberCell.vue -->
<!-- Inline editable number (prices, quantities). Commits on Enter / blur; the parent calls the
     validated domain setter, and when it refuses the value the cell falls back to the stored one. -->
<script setup lang="ts">
import { nextTick, ref, watch } from "vue"
import { cn } from "@/lib/utils"

const props = withDefaults(defineProps<{ value: number; step?: number; min?: number; integer?: boolean; label?: string; suffix?: string; class?: string }>(), {
  step: 0.5,
  min: 0,
  integer: false,
})
const emit = defineEmits<{ commit: [number] }>()

const draft = ref(String(props.value))
watch(
  () => props.value,
  (v) => (draft.value = String(v)),
)

async function commit(): Promise<void> {
  const raw = String(draft.value).trim()
  const n = raw === "" ? Number.NaN : Number(raw)
  if (n !== props.value) emit("commit", n)
  await nextTick()
  draft.value = String(props.value)
}
</script>

<template>
  <div :class="cn('relative inline-flex items-center', props.class)">
    <input
      v-model="draft"
      type="number"
      :step="integer ? 1 : step"
      :min="min"
      inputmode="decimal"
      :aria-label="label"
      class="h-8 w-20 rounded-md border border-input bg-transparent px-2 text-right text-sm tabular-nums shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      :class="suffix ? (suffix.length > 1 ? 'w-24 pr-9' : 'pr-6') : ''"
      @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
      @blur="commit"
    />
    <span v-if="suffix" class="pointer-events-none absolute right-2 text-xs text-muted-foreground">{{ suffix }}</span>
  </div>
</template>
