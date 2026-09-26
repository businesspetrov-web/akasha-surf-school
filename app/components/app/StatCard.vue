<!-- app/components/app/StatCard.vue -->
<script setup lang="ts">
import { computed, resolveComponent, type Component } from "vue"
import { ArrowDownRight, ArrowUpRight } from "lucide-vue-next"
import { Card } from "@/components/ui/card"
import Sparkline from "@/components/charts/Sparkline.vue"
import { cn } from "@/lib/utils"

// FU1: `:is` used to hold that component's name as a plain quoted string, resolved against Vue's
// runtime component registry — which only holds explicitly *registered* components. The Nuxt
// component this page links through is wired up as a compile-time transform (the template
// compiler rewrites a literal tag with that name), not a global registration — so the browser saw
// a literal, unresolved lower-cased element and every KPI card was a dead link. `resolveComponent`
// runs the SAME lookup Vue does for a template tag, but from script — the `#components` barrel
// Nuxt auto-generates would also work, but does not resolve under this repo's vue-tsc config, and
// `resolveComponent` needs no import path at all.
const NuxtLink = resolveComponent("NuxtLink")

const props = withDefaults(
  defineProps<{
    label: string
    value: string | number
    icon?: Component
    delta?: number
    deltaLabel?: string
    spark?: number[]
    tone?: "default" | "success" | "warning" | "danger" | "info"
    hint?: string
    to?: string
    class?: string
  }>(),
  { tone: "default" },
)

const toneClasses = computed(
  () =>
    ({
      default: "text-primary bg-primary/10",
      success: "text-success bg-success/12",
      warning: "text-warning-foreground bg-warning/15",
      danger: "text-destructive bg-destructive/12",
      info: "text-info bg-info/12",
    })[props.tone],
)
const sparkColor = computed(
  () =>
    ({
      default: "var(--primary)",
      success: "var(--success)",
      warning: "var(--warning)",
      danger: "var(--destructive)",
      info: "var(--info)",
    })[props.tone],
)
const deltaPositive = computed(() => (props.delta ?? 0) >= 0)
</script>

<template>
  <component
    :is="to ? NuxtLink : 'div'"
    :to="to"
    :class="cn('block', to && 'transition-transform hover:-translate-y-0.5')"
  >
    <Card
      :class="cn('relative h-full overflow-hidden p-5', to && 'hover:border-primary/40 hover:shadow-md', props.class)"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-medium text-muted-foreground">{{ label }}</p>
          <p class="mt-2 text-3xl font-bold tracking-tight tabular-nums text-foreground">{{ value }}</p>
        </div>
        <div v-if="icon" :class="cn('flex size-10 shrink-0 items-center justify-center rounded-lg', toneClasses)">
          <component :is="icon" class="size-5" />
        </div>
      </div>

      <div class="mt-3 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2 text-xs">
          <span
            v-if="delta !== undefined"
            :class="
              cn(
                'inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-semibold',
                deltaPositive ? 'bg-success/12 text-success' : 'bg-destructive/12 text-destructive',
              )
            "
          >
            <component :is="deltaPositive ? ArrowUpRight : ArrowDownRight" class="size-3" />
            {{ Math.abs(delta) }}%
          </span>
          <span v-if="deltaLabel || hint" class="text-muted-foreground">{{ deltaLabel ?? hint }}</span>
        </div>
        <div v-if="spark && spark.length" class="w-24">
          <Sparkline :data="spark" :stroke="sparkColor" :height="32" />
        </div>
      </div>
    </Card>
  </component>
</template>
