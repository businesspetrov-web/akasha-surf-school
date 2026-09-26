<!-- app/components/app/InfoHint.vue -->
<script setup lang="ts">
import { Info } from "lucide-vue-next"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"

/**
 * The universal "info icon" — an inline hint that stays hidden until hover, per the
 * project's UI convention: explanatory text always goes through a tooltip, never inline,
 * so the page stays clean until someone actually wants the explanation.
 * Wraps its own TooltipProvider so it works standalone anywhere it is dropped, without
 * depending on a provider from the surrounding layout.
 */
withDefaults(
  defineProps<{
    text: string
    side?: "top" | "right" | "bottom" | "left"
  }>(),
  { side: "top" },
)
</script>

<template>
  <TooltipProvider :delay-duration="150">
    <Tooltip>
      <TooltipTrigger as-child>
        <button
          type="button"
          class="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
          :aria-label="text"
        >
          <Info class="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent :side="side" class="max-w-xs text-xs">
        {{ text }}
      </TooltipContent>
    </Tooltip>
  </TooltipProvider>
</template>
