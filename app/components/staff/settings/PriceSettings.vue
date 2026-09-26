<!-- app/components/staff/settings/PriceSettings.vue -->
<!-- Lesson prices per sport / level / type / product and rental prices per equipment. Every cell is
     saved through the validated setter (no negative prices). -->
<script setup lang="ts">
import { computed, ref } from "vue"
import type { EquipKind, Level, LessonType, SportId, Tier } from "@/types/domain"
import { Card } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { setLessonPrice, setRentalPrice } from "@/lib/domain/settings"
import { cn } from "@/lib/utils"

const dbs = useDb()
const run = useRun()
const { t, L, eur } = useI18n()

const sports = computed(() => dbs.db.sports.filter((s) => dbs.db.prices.some((p) => p.sportId === s.id)))
const sportId = ref<SportId>(sports.value[0]?.id ?? "surf")
const rows = computed(() => dbs.db.prices.filter((p) => p.sportId === sportId.value))
const flat = computed(() => dbs.db.sports.filter((s) => s.flatPrice !== undefined))

function saveLesson(key: { sportId: SportId; level: Level; type: LessonType }, field: "single" | "pack4" | "pack7", v: number): void {
  run((db, actor) => setLessonPrice(db, actor, key, field, v), "common.saved")
}
function saveRental(kind: EquipKind, tier: Tier, field: "hour" | "day", v: number): void {
  run((db, actor) => setRentalPrice(db, actor, kind, tier, field, v), "common.saved")
}
</script>

<template>
  <div class="space-y-5">
    <Card class="p-0">
      <div class="space-y-3 p-5 pb-3">
        <div>
          <h3 class="font-semibold">{{ t("settings.lessonPrices") }}</h3>
          <p class="text-sm text-muted-foreground">{{ t("settings.lessonPricesHelp") }}</p>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="s in sports"
            :key="s.id"
            type="button"
            :class="cn('rounded-full border px-3 py-1 text-xs font-medium', sportId === s.id ? 'border-primary bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')"
            @click="sportId = s.id"
          >
            {{ L(s.name) }}
          </button>
        </div>
      </div>
      <div class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("common.level") }}</TableHead>
              <TableHead>{{ t("settings.type") }}</TableHead>
              <TableHead class="text-right">{{ t("settings.single") }}</TableHead>
              <TableHead class="text-right">{{ t("settings.pack4") }}</TableHead>
              <TableHead class="text-right">{{ t("settings.pack7") }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="p in rows" :key="`${p.level}-${p.type}`">
              <TableCell>{{ t(`level.${p.level}`) }}</TableCell>
              <TableCell>{{ t(`type.${p.type}`) }}</TableCell>
              <TableCell v-for="f in (['single', 'pack4', 'pack7'] as const)" :key="f" class="text-right">
                <NumberCell :value="p[f]" suffix="€" :label="`${t(`level.${p.level}`)} ${t(`type.${p.type}`)} ${t(`settings.${f}`)}`" @commit="(v) => saveLesson(p, f, v)" />
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
      <p v-if="flat.length" class="px-5 py-3 text-xs text-muted-foreground">
        {{ t("settings.flatPrices") }}: <span v-for="(s, i) in flat" :key="s.id">{{ i ? ", " : "" }}{{ L(s.name) }} {{ eur(s.flatPrice!) }}</span>
      </p>
    </Card>

    <Card class="p-0">
      <div class="p-5 pb-3">
        <h3 class="font-semibold">{{ t("settings.rentalPrices") }}</h3>
        <p class="text-sm text-muted-foreground">{{ t("settings.rentalPricesHelp") }}</p>
      </div>
      <div class="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{{ t("settings.equipment") }}</TableHead>
              <TableHead class="text-right">{{ t("common.perHour") }}</TableHead>
              <TableHead class="text-right">{{ t("common.perDay") }}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow v-for="r in dbs.db.rentalPrices" :key="`${r.kind}-${r.tier}`">
              <TableCell>
                {{ t(`equip.${r.kind}`) }}
                <span v-if="r.tier" class="block text-xs text-muted-foreground">{{ t(`tier.${r.tier}`) }}</span>
              </TableCell>
              <TableCell class="text-right"><NumberCell :value="r.hour" suffix="€" :label="`${t(`equip.${r.kind}`)} ${t('common.perHour')}`" @commit="(v) => saveRental(r.kind, r.tier, 'hour', v)" /></TableCell>
              <TableCell class="text-right"><NumberCell :value="r.day" suffix="€" :label="`${t(`equip.${r.kind}`)} ${t('common.perDay')}`" @commit="(v) => saveRental(r.kind, r.tier, 'day', v)" /></TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>
    </Card>
  </div>
</template>
