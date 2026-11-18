<!-- app/pages/staff/inventory.vue -->
<!-- Inventory & deposits: physical stock by base and category with sizes, quantities and
     condition; items linked to a bookable pool set that pool's quantity (repair = not bookable).
     Second tab: rental deposits held / refunded / retained. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Boxes, Pencil, Plus, Search, Wrench, PackageCheck, Package } from "lucide-vue-next"
import type { BaseId, InventoryItem } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { CATEGORIES, CONDITIONS, inventoryTotals, linkedQty, peakUseToday } from "@/lib/domain/inventory"
import { depositsHeld } from "@/lib/domain/deposits"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import InventoryItemDialog from "@/components/staff/inventory/InventoryItemDialog.vue"
import DepositsPanel from "@/components/staff/inventory/DepositsPanel.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const session = useSession()
const { t, L } = useI18n()

const tab = ref("items")
const isManager = computed(() => session.role === "manager")
// Reception works at its own base; the manager can look at both.
const base = ref<string>(session.baseId)
const baseId = computed<BaseId | null>(() => (!isManager.value ? session.baseId : base.value === "all" ? null : (base.value as BaseId)))
const category = ref<string>("all")
const condition = ref<InventoryItem["condition"] | "all">("all")
const q = ref("")

const inBase = computed(() => dbs.db.inventory.filter((i) => !baseId.value || i.baseId === baseId.value))
const filtered = computed(() => {
  const s = q.value.trim().toLowerCase()
  return inBase.value.filter(
    (i) =>
      (category.value === "all" || i.category === category.value) &&
      (condition.value === "all" || i.condition === condition.value) &&
      (!s || `${i.name} ${i.size} ${i.note}`.toLowerCase().includes(s)),
  )
})
const totals = computed(() => inventoryTotals(filtered.value))
const groups = computed(() =>
  dbs.db.bases
    .filter((b) => !baseId.value || b.id === baseId.value)
    .map((b) => ({
      base: b,
      cats: CATEGORIES.map((c) => ({
        cat: c,
        items: filtered.value.filter((i) => i.baseId === b.id && i.category === c).sort((x, y) => x.name.localeCompare(y.name) || x.size.localeCompare(y.size)),
      })).filter((g) => g.items.length),
    }))
    .filter((g) => g.cats.length),
)
// Bookable pools of the base(s): pool qty, linked stock, peak booked for the rest of today.
const pools = computed(() =>
  dbs.db.pools
    .filter((p) => !baseId.value || p.baseId === baseId.value)
    .map((p) => ({ pool: p, linked: linkedQty(dbs.db.inventory, p.id), booked: peakUseToday(dbs.db, p.id), hasItems: dbs.db.inventory.some((i) => i.poolId === p.id) })),
)
const heldCount = computed(() => depositsHeld(dbs.db, baseId.value).count)

const poolLabel = (id: string | null) => {
  const p = id ? dbs.db.pools.find((x) => x.id === id) : undefined
  return p ? `${t(`equip.${p.kind}`)}${p.tier ? ` · ${t(`rent.tierShort.${p.tier}`)}` : ""}` : ""
}
const COND_TONE = { good: "green", worn: "amber", repair: "red" } as const
const COND_FILTERS: (InventoryItem["condition"] | "all")[] = ["all", ...CONDITIONS]

const dialogOpen = ref(false)
const editing = ref<InventoryItem | null>(null)
function openNew(): void {
  editing.value = null
  dialogOpen.value = true
}
function openEdit(i: InventoryItem): void {
  editing.value = i
  dialogOpen.value = true
}
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('inv.title')" :description="t('inv.desc')">
      <template #actions>
        <Button v-if="tab === 'items'" class="h-10" @click="openNew"><Plus class="size-4" />{{ t("inv.add") }}</Button>
      </template>
    </PageHeader>

    <Tabs v-model="tab" class="space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <TabsList class="h-11 w-full sm:w-auto">
          <TabsTrigger value="items" class="h-9 flex-1 px-4 sm:flex-none">{{ t("inv.tabItems") }}</TabsTrigger>
          <TabsTrigger value="deposits" class="h-9 flex-1 px-4 sm:flex-none">{{ t("inv.tabDeposits") }} · {{ heldCount }}</TabsTrigger>
        </TabsList>
        <Select v-if="isManager" v-model="base">
          <SelectTrigger class="h-10 w-full sm:w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{{ t("inv.allBases") }}</SelectItem>
            <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <TabsContent value="items" class="space-y-4">
        <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard :label="t('inv.statLines')" :value="totals.items" :icon="Boxes" />
          <StatCard :label="t('inv.statUnits')" :value="totals.units" :icon="Package" />
          <StatCard :label="t('inv.statBookable')" :value="totals.bookable" :icon="PackageCheck" tone="success" :hint="t('inv.statBookableHint')" />
          <StatCard :label="t('inv.statRepair')" :value="totals.repair" :icon="Wrench" :tone="totals.repair ? 'warning' : 'default'" />
        </div>

        <Card class="space-y-2 p-4">
          <h2 class="flex items-center gap-1.5 text-sm font-semibold">{{ t("inv.poolsTitle") }} <InfoHint :text="t('inv.poolsHint')" /></h2>
          <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <div v-for="p in pools" :key="p.pool.id" class="flex items-start justify-between gap-3 rounded-md border px-3 py-2 text-sm">
              <div class="min-w-0">
                <p class="font-medium leading-snug">{{ poolLabel(p.pool.id) }}</p>
                <p class="text-xs text-muted-foreground">
                  <template v-if="!baseId">{{ L(dbs.db.bases.find((b) => b.id === p.pool.baseId)?.name).split(" ")[0] }} · </template>
                  <template v-if="p.booked">{{ t("inv.bookedToday", { n: p.booked }) }}</template>
                </p>
                <p v-if="!p.hasItems" class="text-xs text-warning-foreground">{{ t("inv.noItems") }}</p>
                <p v-else-if="p.linked !== p.pool.qty" class="text-xs text-warning-foreground">{{ t("inv.outOfSync", { n: p.linked }) }}</p>
              </div>
              <span class="shrink-0 text-xl font-semibold tabular-nums">{{ p.pool.qty }}</span>
            </div>
          </div>
        </Card>

        <div class="flex flex-wrap items-center gap-2">
          <div class="relative w-full sm:w-64">
            <Search class="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input v-model="q" class="h-10 pl-9" :placeholder="t('inv.search')" />
          </div>
          <Select v-model="category">
            <SelectTrigger class="h-10 w-full sm:w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("inv.allCategories") }}</SelectItem>
              <SelectItem v-for="c in CATEGORIES" :key="c" :value="c">{{ t(`inv.cat.${c}`) }}</SelectItem>
            </SelectContent>
          </Select>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="c in COND_FILTERS"
              :key="c"
              type="button"
              :class="cn('h-9 rounded-full border px-3 text-xs font-medium', condition === c ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-accent')"
              @click="condition = c"
            >
              {{ c === "all" ? t("common.all") : t(`inv.cond.${c}`) }}
            </button>
          </div>
        </div>

        <EmptyState v-if="!groups.length" :icon="Boxes" :title="t('inv.empty')" :description="t('inv.emptyDesc')">
          <Button class="mt-2 h-10" @click="openNew"><Plus class="size-4" />{{ t("inv.add") }}</Button>
        </EmptyState>
        <section v-for="g in groups" :key="g.base.id" class="space-y-3">
          <h2 v-if="!baseId" class="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{{ L(g.base.name) }}</h2>
          <Card v-for="c in g.cats" :key="c.cat" class="p-0">
            <div class="flex items-center justify-between border-b px-4 py-2.5">
              <h3 class="font-semibold">{{ t(`inv.cat.${c.cat}`) }}</h3>
              <span class="text-sm text-muted-foreground tabular-nums">{{ t("inv.units", { n: c.items.reduce((n, i) => n + i.qty, 0) }) }}</span>
            </div>
            <ul class="divide-y">
              <li v-for="i in c.items" :key="i.id" class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium">
                    {{ i.name }} <span v-if="i.size" class="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs font-normal tabular-nums">{{ i.size }}</span>
                  </p>
                  <p class="truncate text-xs text-muted-foreground">
                    <template v-if="i.poolId">{{ t("inv.feeds", { pool: poolLabel(i.poolId) }) }}</template>
                    <template v-else>{{ t("inv.notBookable") }}</template>
                    <template v-if="i.note"> · {{ i.note }}</template>
                  </p>
                </div>
                <span class="w-12 text-right text-base font-semibold tabular-nums">× {{ i.qty }}</span>
                <StatusPill :status="i.condition" :tone="COND_TONE[i.condition]" :label="t(`inv.cond.${i.condition}`)" />
                <Button size="icon-sm" variant="ghost" :aria-label="t('common.edit')" @click="openEdit(i)"><Pencil class="size-3.5" /></Button>
              </li>
            </ul>
          </Card>
        </section>
      </TabsContent>

      <TabsContent value="deposits">
        <DepositsPanel :base-id="baseId" />
      </TabsContent>
    </Tabs>

    <InventoryItemDialog v-model:open="dialogOpen" :item="editing" :base-id="baseId ?? session.baseId" />
  </div>
</template>
