<!-- app/components/brand/AkashaLogo.vue -->
<!-- Approximation of the Akasha Surf School mark (indigo sun, yellow board, teal wave). Replace with public/logo.png when the original file is available. -->
<script setup lang="ts">
withDefaults(defineProps<{ size?: number; withText?: boolean }>(), { size: 40, withText: false })
</script>

<template>
  <span class="inline-flex items-center gap-2">
    <svg :width="size" :height="size" viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="36" cy="26" r="22" fill="#3a2d5e" />
      <path d="M40 6 C31 14 30 28 34 40 L42 38 C45 26 45 14 40 6 Z" fill="#f2cf3b" />
      <path d="M2 36 C14 24 30 26 44 38 C50 43 56 44 62 41 C58 52 44 56 30 50 C20 46 12 42 2 36 Z" fill="#2bb3b1" />
    </svg>
    <span v-if="withText" class="leading-none">
      <span class="block text-lg font-extrabold tracking-tight">Akasha</span>
      <span class="block text-[10px] font-semibold uppercase tracking-[0.2em] opacity-70">Surf School</span>
    </span>
  </span>
</template>
