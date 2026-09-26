<!-- app/components/app/PageHeader.vue -->
<script setup lang="ts">
import { cn } from "@/lib/utils"
defineProps<{ title: string; description?: string; eyebrow?: string; class?: string }>()
</script>

<template>
  <div :class="cn('flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', $props.class)">
    <div class="min-w-0">
      <p v-if="eyebrow" class="mb-1 text-xs font-semibold uppercase tracking-wider text-primary">{{ eyebrow }}</p>
      <h1 class="truncate text-2xl font-bold tracking-tight text-foreground">{{ title }}</h1>
      <p v-if="description" class="mt-1 text-sm text-muted-foreground">{{ description }}</p>
    </div>
    <!-- flex-wrap: on a narrow screen the actions wrap to a new line instead of overflowing;
         sm:shrink-0 + justify-end: buttons never get squeezed by a long description and stay right-aligned -->
    <div class="flex flex-wrap items-center justify-end gap-2 sm:shrink-0">
      <slot name="actions" />
    </div>
  </div>
</template>
