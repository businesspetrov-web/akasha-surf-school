<!-- app/components/shared/ClientPicker.vue -->
<!-- Find a client by name, phone or e-mail (reception's most frequent action). v-model = client id.
     Shows the old-debt warning next to the picked client. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Search, TriangleAlert, X } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { searchClients } from "@/lib/domain/clients"
import { balanceOf } from "@/lib/domain/tab"
import { Input } from "@/components/ui/input"

const model = defineModel<string | null>({ default: null })
const props = withDefaults(defineProps<{ placeholder?: string; includeChildren?: boolean }>(), { includeChildren: true })
const dbs = useDb()
const { t, eur } = useI18n()
const q = ref("")
const focused = ref(false)

const picked = computed(() => (model.value ? dbs.db.clients.find((c) => c.id === model.value) : undefined))
const results = computed(() =>
  q.value.trim().length < 2 ? [] : searchClients(dbs.db, q.value).filter((c) => props.includeChildren || !c.parentId).slice(0, 8),
)
const debt = computed(() => (picked.value ? balanceOf(dbs.db, picked.value.id) : null))

function blur(): void {
  setTimeout(() => (focused.value = false), 150)
}

function choose(id: string): void {
  model.value = id
  q.value = ""
  focused.value = false
}
</script>

<template>
  <div class="relative">
    <div v-if="picked" class="flex items-center justify-between gap-2 rounded-md border bg-accent/40 px-3 py-2">
      <div class="min-w-0">
        <p class="truncate text-sm font-semibold">{{ picked.firstName }} {{ picked.lastName }}</p>
        <p class="truncate text-xs text-muted-foreground">{{ picked.phone || "—" }} · {{ picked.email || "—" }}</p>
        <p v-if="debt && debt.oldDue > 0" class="mt-0.5 inline-flex items-center gap-1 text-xs font-medium text-warning-foreground">
          <TriangleAlert class="size-3.5 text-warning" />{{ t("picker.oldDebt", { amount: eur(debt.oldDue) }) }}
        </p>
      </div>
      <button type="button" class="rounded p-1 text-muted-foreground hover:text-foreground" :aria-label="t('common.close')" @click="model = null"><X class="size-4" /></button>
    </div>
    <template v-else>
      <Search class="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
      <Input v-model="q" class="pl-8" :placeholder="placeholder ?? t('picker.placeholder')" @focus="focused = true" @blur="blur" />
      <div v-if="focused && results.length" class="absolute z-50 mt-1 w-full overflow-hidden rounded-md border bg-popover shadow-lg">
        <button v-for="c in results" :key="c.id" type="button" class="block w-full px-3 py-2 text-left hover:bg-accent" @mousedown.prevent="choose(c.id)">
          <span class="text-sm font-medium">{{ c.firstName }} {{ c.lastName }}</span>
          <span v-if="c.parentId" class="ml-1 text-xs text-primary">({{ t("picker.child") }})</span>
          <span class="block text-xs text-muted-foreground">{{ c.phone || "—" }} · {{ c.email || "—" }}</span>
        </button>
      </div>
      <p v-else-if="focused && q.trim().length >= 2" class="absolute z-50 mt-1 w-full rounded-md border bg-popover px-3 py-2 text-xs text-muted-foreground shadow">{{ t("picker.noResults") }}</p>
    </template>
  </div>
</template>
