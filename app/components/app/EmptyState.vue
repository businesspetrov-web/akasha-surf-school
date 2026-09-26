<!-- app/components/app/EmptyState.vue -->
<script setup lang="ts">
import type { Component } from "vue"
import { cn } from "@/lib/utils"
defineProps<{ icon?: Component; title: string; description?: string; class?: string }>()
</script>

<template>
  <div
    :class="
      cn(
        'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed py-12 text-center',
        $props.class,
      )
    "
  >
    <div v-if="icon" class="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
      <component :is="icon" class="size-5" />
    </div>
    <p class="text-sm font-medium text-foreground">{{ title }}</p>
    <p v-if="description" class="max-w-sm text-sm text-muted-foreground">{{ description }}</p>
    <slot />
  </div>
</template>
