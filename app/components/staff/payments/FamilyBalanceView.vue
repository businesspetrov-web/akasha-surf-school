<!-- app/components/staff/payments/FamilyBalanceView.vue -->
<!-- The family's balance (parent + children): due per person, the family total (owed vs on account)
     and, optionally, every open line with whose it is. Accepts the parent's or a child's id. -->
<script setup lang="ts">
import { computed } from "vue"
import { Users } from "lucide-vue-next"
import { useDb } from "@/stores/db"
import { useI18n } from "@/composables/useI18n"
import { familyBalance } from "@/lib/domain/ledger"
import { clientName } from "@/lib/domain/core"
import { cn } from "@/lib/utils"

const props = withDefaults(defineProps<{ clientId: string; showLines?: boolean }>(), { showLines: true })
const dbs = useDb()
const { t, eur, stampShort } = useI18n()

const fam = computed(() => familyBalance(dbs.db, props.clientId))
const openLines = computed(() => fam.value.entries.filter((e) => !e.paymentId).reverse())
const dueTone = (n: number) => (n > 0 ? "text-destructive" : n < 0 ? "text-success" : "text-muted-foreground")
</script>

<template>
  <div class="text-sm">
    <ul class="divide-y">
      <li v-for="m in fam.members" :key="m.client.id" class="flex items-center gap-2 px-4 py-2">
        <Users v-if="m.client.id === fam.parentId" class="size-3.5 shrink-0 text-muted-foreground" />
        <span v-else class="w-3.5 shrink-0 text-center text-muted-foreground">↳</span>
        <NuxtLink :to="`/staff/clients/${m.client.id}`" class="min-w-0 flex-1 truncate font-medium hover:text-primary hover:underline">{{ m.client.firstName }} {{ m.client.lastName }}</NuxtLink>
        <span class="text-[11px] text-muted-foreground">{{ m.client.id === fam.parentId ? t("pay.family.parent") : t("pay.family.child") }}</span>
        <span :class="cn('w-20 text-right font-semibold tabular-nums', dueTone(m.balance.due))">{{ m.balance.due < 0 ? "+" : "" }}{{ eur(Math.abs(m.balance.due)) }}</span>
      </li>
    </ul>
    <div class="grid grid-cols-3 divide-x border-y bg-muted/40 text-center">
      <div class="px-2 py-2">
        <p class="text-[11px] uppercase tracking-wide text-muted-foreground">{{ t("pay.outstanding") }}</p>
        <p class="font-semibold tabular-nums text-destructive">{{ eur(fam.outstanding) }}</p>
      </div>
      <div class="px-2 py-2">
        <p class="text-[11px] uppercase tracking-wide text-muted-foreground">{{ t("pay.onAccount") }}</p>
        <p class="font-semibold tabular-nums text-success">{{ eur(fam.onAccount) }}</p>
      </div>
      <div class="px-2 py-2">
        <p class="text-[11px] uppercase tracking-wide text-muted-foreground">{{ t("pay.family.net") }}</p>
        <p :class="cn('font-bold tabular-nums', dueTone(fam.due))">{{ eur(fam.due) }}</p>
      </div>
    </div>
    <ul v-if="showLines && openLines.length" class="max-h-64 divide-y overflow-y-auto">
      <li v-for="e in openLines" :key="e.id" class="flex items-center gap-2 px-4 py-1.5">
        <span class="w-20 shrink-0 truncate text-[11px] font-medium text-muted-foreground">{{ clientName(dbs.db, e.clientId).split(" ")[0] }}</span>
        <span class="min-w-0 flex-1">
          <span class="block truncate">{{ e.description }}</span>
          <span class="block text-[11px] text-muted-foreground">{{ stampShort(e.at) }} · {{ t(`source.${e.source}`) }}</span>
        </span>
        <span :class="cn('shrink-0 tabular-nums', e.amount < 0 && 'text-success')">{{ eur(e.amount) }}</span>
      </li>
    </ul>
    <p v-else-if="showLines" class="px-4 py-4 text-center text-xs text-muted-foreground">{{ t("pay.family.noOpen") }}</p>
  </div>
</template>
