<!-- app/components/account/AccountLevels.vue -->
<!-- Level per sport for the client and each child — read-only, the instructors set it. -->
<script setup lang="ts">
import { computed } from "vue"
import type { Level } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { childrenOf } from "@/lib/domain/clients"

const dbs = useDb()
const session = useSession()
const { t, L } = useI18n()

const people = computed(() => (session.client ? [session.client, ...childrenOf(dbs.db, session.client.id)] : []))
const sports = computed(() => dbs.db.sports.filter((s) => s.lesson && s.flatPrice === undefined))
const STEP: Record<Level, number> = { beginner: 1, intermediate: 2, advanced: 3 }
</script>

<template>
  <div class="space-y-4">
    <p class="text-sm text-muted-foreground">{{ t("acct.levelsIntro") }}</p>
    <section v-for="p in people" :key="p.id" class="overflow-hidden rounded-2xl border bg-card">
      <h3 class="border-b bg-muted/40 px-4 py-2.5 text-sm font-bold">
        {{ p.firstName }} {{ p.lastName }}<span v-if="p.parentId" class="ml-2 text-xs font-normal text-muted-foreground">{{ t("acct.child") }}</span>
      </h3>
      <ul class="divide-y">
        <li v-for="s in sports" :key="s.id" class="flex items-center gap-3 px-4 py-2.5">
          <AppIcon :name="s.icon" class="size-4 shrink-0 text-brand-teal" />
          <span class="min-w-0 flex-1 truncate text-sm">{{ L(s.name) }}</span>
          <template v-if="p.levels[s.id]">
            <span class="flex gap-0.5" aria-hidden="true">
              <span v-for="i in 3" :key="i" class="h-2 w-4 rounded-full" :class="i <= STEP[p.levels[s.id]!] ? 'bg-brand-teal' : 'bg-muted'" />
            </span>
            <span class="w-24 text-right text-sm font-semibold">{{ t(`level.${p.levels[s.id]}`) }}</span>
          </template>
          <span v-else class="w-24 text-right text-xs text-muted-foreground">{{ t("acct.notAssessed") }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>
