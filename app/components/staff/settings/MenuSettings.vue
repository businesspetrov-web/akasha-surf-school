<!-- app/components/staff/settings/MenuSettings.vue -->
<!-- Café menu: 4 categories, prices and availability; add a new item. Demo menu until the school
     sends the real one. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { Plus } from "lucide-vue-next"
import type { MenuItem } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { addMenuItem, updateMenuItem } from "@/lib/domain/settings"
import { cn } from "@/lib/utils"

const dbs = useDb()
const run = useRun()
const { t, L } = useI18n()

const CATS: MenuItem["category"][] = ["coffee", "soft", "food", "bar"]
const groups = computed(() => CATS.map((c) => ({ c, items: dbs.db.menu.filter((m) => m.category === c) })))

const nf = ref({ category: "coffee" as MenuItem["category"], bg: "", en: "", price: "" as string | number })
const nValid = computed(() => nf.value.bg.trim().length > 0 && String(nf.value.price).trim() !== "" && Number(nf.value.price) >= 0)

function add(): void {
  if (!nValid.value) return
  const input = { category: nf.value.category, name: { bg: nf.value.bg, en: nf.value.en }, price: Number(nf.value.price) }
  if (run((db, actor) => addMenuItem(db, actor, input), "settings.menuAdded")) nf.value = { ...nf.value, bg: "", en: "", price: "" }
}
function setPrice(id: string, v: number): void {
  run((db, actor) => updateMenuItem(db, actor, id, { price: v }), "common.saved")
}
function setActive(id: string, v: boolean): void {
  run((db, actor) => updateMenuItem(db, actor, id, { active: v }))
}
</script>

<template>
  <div class="space-y-5">
    <p class="text-sm text-muted-foreground">{{ t("settings.menuHelp") }}</p>
    <div class="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Card v-for="g in groups" :key="g.c" class="p-0">
        <h3 class="p-4 pb-2 font-semibold">{{ t(`settings.menuCat.${g.c}`) }}</h3>
        <ul class="divide-y">
          <li v-for="m in g.items" :key="m.id" :class="cn('flex items-center gap-3 px-4 py-2 text-sm', !m.active && 'opacity-60')">
            <span class="min-w-0 flex-1 truncate">{{ L(m.name) }}</span>
            <NumberCell :value="m.price" suffix="€" :step="0.1" :label="L(m.name)" @commit="(v) => setPrice(m.id, v)" />
            <Switch :model-value="m.active" :aria-label="t('settings.active')" @update:model-value="(v: boolean) => setActive(m.id, v)" />
          </li>
        </ul>
      </Card>
    </div>
    <Card class="p-4">
      <h3 class="mb-3 font-semibold">{{ t("settings.addMenuItem") }}</h3>
      <form class="grid grid-cols-2 gap-2 sm:grid-cols-5" @submit.prevent="add">
        <Select v-model="nf.category">
          <SelectTrigger class="col-span-2 sm:col-span-1"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem v-for="c in CATS" :key="c" :value="c">{{ t(`settings.menuCat.${c}`) }}</SelectItem>
          </SelectContent>
        </Select>
        <Input v-model="nf.bg" :placeholder="t('settings.nameBg')" maxlength="40" />
        <Input v-model="nf.en" :placeholder="t('settings.nameEn')" maxlength="40" />
        <Input v-model="nf.price" type="number" min="0" step="0.1" inputmode="decimal" :placeholder="t('settings.priceEur')" />
        <Button type="submit" :disabled="!nValid"><Plus class="size-4" />{{ t("common.add") }}</Button>
      </form>
    </Card>
  </div>
</template>
