<!-- app/components/staff/pos/PosOpenTabs.vue -->
<!-- Open tabs of the base: every client who still owes something here. Old debt (rolled over from
     previous days) is highlighted and sorted first. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { ChevronRight, History, Search } from "lucide-vue-next"
import type { BaseId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { clientName, money } from "@/lib/domain/core"
import { balanceOf } from "@/lib/domain/tab"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"

const props = defineProps<{ baseId: BaseId }>()
const emit = defineEmits<{ open: [clientId: string] }>()
const dbs = useDb()
const { t, eur } = useI18n()
const q = ref("")

type OpenTab = { clientId: string; name: string; phone: string; due: number; oldDue: number; lines: number }

const tabs = computed<OpenTab[]>(() => {
  const ids = new Set(dbs.db.tab.filter((e) => e.clientId && !e.paymentId && e.baseId === props.baseId).map((e) => e.clientId!))
  const out: OpenTab[] = []
  for (const id of ids) {
    const b = balanceOf(dbs.db, id)
    if (b.due <= 0) continue
    const c = dbs.db.clients.find((x) => x.id === id)
    out.push({ clientId: id, name: clientName(dbs.db, id), phone: c?.phone ?? "", due: b.due, oldDue: b.oldDue, lines: b.unpaid.length })
  }
  return out.sort((a, b) => b.oldDue - a.oldDue || b.due - a.due)
})
const filtered = computed(() => {
  const s = q.value.trim().toLowerCase()
  if (!s) return tabs.value
  const digits = s.replace(/\D/g, "")
  return tabs.value.filter((x) => x.name.toLowerCase().includes(s) || (digits.length >= 3 && x.phone.replace(/\D/g, "").includes(digits)))
})
const totalDue = computed(() => money(tabs.value.reduce((s, x) => s + x.due, 0)))
const oldCount = computed(() => tabs.value.filter((x) => x.oldDue > 0).length)
</script>

<template>
  <div class="space-y-3">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <p class="text-sm text-muted-foreground">
        {{ t("pos.openCount", { n: tabs.length }) }} · <b class="text-foreground tabular-nums">{{ eur(totalDue) }}</b>
      </p>
      <span v-if="oldCount" class="inline-flex items-center gap-1 rounded-md bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground"><History class="size-3.5" />{{ t("pos.oldCount", { n: oldCount }) }}</span>
    </div>
    <div class="relative">
      <Search class="pointer-events-none absolute left-2.5 top-3 size-4 text-muted-foreground" />
      <Input v-model="q" class="h-10 pl-8" :placeholder="t('pos.searchTabs')" />
    </div>
    <p v-if="!filtered.length" class="rounded-lg border border-dashed py-8 text-center text-sm text-muted-foreground">{{ t("pos.noOpenTabs") }}</p>
    <ul v-else class="divide-y overflow-hidden rounded-lg border bg-card">
      <li v-for="x in filtered" :key="x.clientId">
        <button type="button" :class="cn('flex w-full items-center gap-3 px-3 py-3 text-left transition-colors hover:bg-accent', x.oldDue > 0 && 'bg-warning/5')" @click="emit('open', x.clientId)">
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold">{{ x.name }}</p>
            <p class="truncate text-xs text-muted-foreground">{{ x.phone || "—" }} · {{ t("pos.lines", { n: x.lines }) }}</p>
          </div>
          <div class="text-right">
            <p class="font-bold tabular-nums">{{ eur(x.due) }}</p>
            <p v-if="x.oldDue > 0" class="text-[11px] font-medium text-warning-foreground">{{ t("pos.oldShort", { amount: eur(x.oldDue) }) }}</p>
          </div>
          <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
        </button>
      </li>
    </ul>
  </div>
</template>
