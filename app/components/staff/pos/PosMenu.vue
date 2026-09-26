<!-- app/components/staff/pos/PosMenu.vue -->
<!-- The bar menu in its 4 categories: big tap targets, one tap = one more in the cart. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Coffee, CupSoda, Martini, Sandwich } from "lucide-vue-next"
import type { MenuItem } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { cn } from "@/lib/utils"

const props = defineProps<{ inCart: Record<string, number> }>()
const emit = defineEmits<{ add: [itemId: string] }>()
const dbs = useDb()
const { t, L, eur } = useI18n()

const CATS: { id: MenuItem["category"]; icon: typeof Coffee }[] = [
  { id: "coffee", icon: Coffee },
  { id: "soft", icon: CupSoda },
  { id: "food", icon: Sandwich },
  { id: "bar", icon: Martini },
]
const cat = ref<MenuItem["category"]>("coffee")
const items = computed(() => dbs.db.menu.filter((m) => m.active && m.category === cat.value))
</script>

<template>
  <div class="space-y-3">
    <div class="grid grid-cols-4 gap-1.5 rounded-lg bg-muted p-1" role="tablist">
      <button
        v-for="c in CATS"
        :key="c.id"
        type="button"
        role="tab"
        :aria-selected="cat === c.id"
        :class="cn('flex h-12 min-w-0 flex-col items-center justify-center gap-0.5 rounded-md px-1 text-xs font-semibold transition-colors', cat === c.id ? 'bg-background text-foreground shadow' : 'text-muted-foreground hover:text-foreground')"
        @click="cat = c.id"
      >
        <component :is="c.icon" class="size-4 shrink-0" /><span class="w-full truncate text-center">{{ t(`pos.cat.${c.id}`) }}</span>
      </button>
    </div>
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
      <button
        v-for="m in items"
        :key="m.id"
        type="button"
        class="relative flex min-h-20 flex-col items-start justify-between rounded-xl border bg-card p-3 text-left shadow-xs transition active:scale-[0.97] hover:border-primary/60 hover:bg-primary/5"
        @click="emit('add', m.id)"
      >
        <span class="text-sm font-semibold leading-tight">{{ L(m.name) }}</span>
        <span class="text-sm font-bold tabular-nums text-primary">{{ eur(m.price) }}</span>
        <span v-if="props.inCart[m.id]" class="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-brand-indigo text-xs font-bold text-white tabular-nums">{{ props.inCart[m.id] }}</span>
      </button>
    </div>
  </div>
</template>
