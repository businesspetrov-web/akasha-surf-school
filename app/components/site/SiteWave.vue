<!-- app/components/site/SiteWave.vue -->
<!-- Decorative layered wave used at the bottom of the hero and section breaks. Colours come from
     the caller through `currentColor` (front layer) and `back` (the translucent layers). -->
<script setup lang="ts">
withDefaults(defineProps<{ back?: string; flip?: boolean }>(), { back: "#2bb3b1", flip: false })
</script>

<template>
  <svg
    class="-mb-px block h-auto w-full"
    :class="flip ? 'rotate-180' : ''"
    viewBox="0 0 1440 160"
    preserveAspectRatio="none"
    aria-hidden="true"
  >
    <path
      :fill="back"
      fill-opacity="0.35"
      d="M0 64 C160 20 320 20 480 56 C640 92 800 120 960 96 C1120 72 1280 20 1440 40 L1440 160 L0 160 Z"
    />
    <path
      :fill="back"
      fill-opacity="0.6"
      d="M0 96 C200 60 360 70 540 100 C720 130 880 136 1040 110 C1200 84 1320 70 1440 84 L1440 160 L0 160 Z"
    />
    <path
      fill="currentColor"
      d="M0 124 C180 104 380 104 560 124 C740 144 920 150 1100 132 C1260 116 1360 112 1440 118 L1440 160 L0 160 Z"
    />
  </svg>
</template>
