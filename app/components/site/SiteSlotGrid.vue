<!-- app/components/site/SiteSlotGrid.vue -->
<!-- Slot grid from findSlots(): free times are tappable, taken ones are greyed with the reason. -->
<script setup lang="ts">
import { computed } from "vue"
import type { SlotOption } from "@/lib/domain/availability"
import { cn } from "@/lib/utils"
import { useI18n } from "@/composables/useI18n"
import { fromMin, toMin } from "@/lib/time"

const props = defineProps<{ slots: SlotOption[]; modelValue: string | null; durationMin: number; group?: boolean }>()
defineEmits<{ (e: "update:modelValue", v: string): void }>()
const { t } = useI18n()

const anyFree = computed(() => props.slots.some((s) => s.available))
function reasonOf(s: SlotOption): string {
  // The slot carries no params, so the equipment reason gets a param-free wording here.
  if (s.reason === "avail.noEquipment") return t("wiz.noEquipment")
  return s.reason ? t(s.reason) : t("avail.unavailable")
}
</script>

<template>
  <div class="space-y-2">
    <p v-if="!anyFree" class="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">{{ t("wiz.noSlots") }}</p>
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <button
        v-for="s in slots"
        :key="s.start"
        type="button"
        :disabled="!s.available"
        :title="s.available ? '' : reasonOf(s)"
        :class="
          cn(
            'flex min-h-16 flex-col items-start rounded-xl border px-3 py-2 text-left transition',
            s.available ? 'bg-card hover:border-primary/60' : 'cursor-not-allowed border-dashed bg-muted/50 text-muted-foreground',
            modelValue === s.start ? 'border-primary bg-primary/5 ring-1 ring-primary' : '',
          )
        "
        @click="s.available && $emit('update:modelValue', s.start)"
      >
        <span :class="cn('text-base font-bold tabular-nums', !s.available && 'line-through decoration-1')">
          {{ s.start }}<span class="text-xs font-medium text-muted-foreground"> – {{ fromMin(toMin(s.start) + durationMin) }}</span>
        </span>
        <span v-if="s.available" class="text-[11px] font-medium text-success">
          {{ group && s.sessionId ? t("wiz.seatsLeft", { n: s.seatsLeft }) : t("wiz.free") }}
        </span>
        <span v-else class="line-clamp-2 text-[11px] leading-snug">{{ reasonOf(s) }}</span>
      </button>
    </div>
  </div>
</template>
