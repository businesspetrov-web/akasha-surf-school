<!-- app/components/account/AccountPackages.vue -->
<!-- Lesson packages: hours used / left, valid until, a warning when one expires within 2 days
     (unused hours are lost). -->
<script setup lang="ts">
import { computed } from "vue"
import { AlertTriangle, Package as PackageIcon } from "lucide-vue-next"
import { Button } from "@/components/ui/button"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { today } from "@/lib/domain/core"
import { packageExpiringSoon, packageHoursLeft } from "@/lib/domain/booking-flow"

const dbs = useDb()
const session = useSession()
const { t, L, eur, dateShort } = useI18n()

const list = computed(() =>
  session.client
    ? dbs.db.packages.filter((p) => p.clientId === session.client!.id).sort((a, b) => b.validUntil.localeCompare(a.validUntil))
    : [],
)
function sportOf(id: string) {
  return dbs.db.sports.find((s) => s.id === id)
}
function expired(validUntil: string): boolean {
  return validUntil < today(dbs.db)
}
</script>

<template>
  <div class="space-y-3">
    <p class="text-sm text-muted-foreground">{{ t("acct.packagesIntro") }}</p>
    <EmptyState v-if="list.length === 0" :icon="PackageIcon" :title="t('acct.noPackages')" :description="t('acct.noPackagesText')">
      <Button as-child variant="outline" class="mt-2"><NuxtLink to="/prices">{{ t("site.navPrices") }}</NuxtLink></Button>
    </EmptyState>
    <article
      v-for="p in list"
      :key="p.id"
      class="rounded-2xl border bg-card p-4"
      :class="expired(p.validUntil) || packageHoursLeft(p) === 0 ? 'opacity-60' : ''"
    >
      <div class="flex items-start gap-3">
        <span class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-teal/15 text-brand-teal"><AppIcon :name="sportOf(p.sportId)?.icon ?? 'Waves'" class="size-5" /></span>
        <div class="min-w-0 flex-1">
          <p class="font-bold">{{ L(sportOf(p.sportId)?.name) }} · {{ t("acct.packHours", { h: p.hours }) }}</p>
          <p class="text-xs text-muted-foreground">{{ t(`level.${p.level}`) }} · {{ t(`type.${p.type}`) }} · {{ eur(p.price) }}</p>
        </div>
        <div class="shrink-0 text-right">
          <p class="text-2xl font-extrabold tabular-nums">{{ packageHoursLeft(p) }}</p>
          <p class="text-[11px] text-muted-foreground">{{ t("acct.hoursLeft") }}</p>
        </div>
      </div>
      <div class="mt-3 h-2 overflow-hidden rounded-full bg-muted">
        <div class="h-full rounded-full bg-brand-teal" :style="{ width: `${(p.usedHours / p.hours) * 100}%` }" />
      </div>
      <div class="mt-2 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{{ t("acct.hoursUsed", { used: p.usedHours, total: p.hours }) }}</span>
        <span>{{ expired(p.validUntil) ? t("acct.expiredOn", { d: dateShort(p.validUntil) }) : t("acct.validUntil", { d: dateShort(p.validUntil) }) }}</span>
      </div>
      <p v-if="packageExpiringSoon(dbs.db, p)" class="mt-3 flex items-start gap-2 rounded-lg bg-warning/15 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
        <AlertTriangle class="mt-0.5 size-4 shrink-0" />{{ t("acct.expiringSoon", { d: dateShort(p.validUntil), h: packageHoursLeft(p) }) }}
      </p>
      <Button
        v-if="!expired(p.validUntil) && packageHoursLeft(p) > 0"
        as-child
        size="sm"
        variant="outline"
        class="mt-3 h-9"
      >
        <NuxtLink :to="{ path: '/book', query: { sport: p.sportId } }">{{ t("acct.bookWithPackage") }}</NuxtLink>
      </Button>
    </article>
  </div>
</template>
