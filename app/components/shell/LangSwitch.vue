<!-- app/components/shell/LangSwitch.vue -->
<script setup lang="ts">
import { useSession } from "@/stores/session"
import { cn } from "@/lib/utils"

defineProps<{ dark?: boolean }>()
const session = useSession()
</script>

<template>
  <div :class="cn('inline-flex rounded-md border p-0.5 text-xs font-semibold', dark ? 'border-white/20' : 'border-border')" role="group" aria-label="Language">
    <button
      v-for="l in ['bg', 'en'] as const"
      :key="l"
      type="button"
      :class="cn('rounded px-2 py-1 uppercase transition-colors', session.lang === l ? (dark ? 'bg-white/20 text-white' : 'bg-primary text-primary-foreground') : dark ? 'text-white/70 hover:text-white' : 'text-muted-foreground hover:text-foreground')"
      @click="session.lang = l"
    >
      {{ l }}
    </button>
  </div>
</template>
