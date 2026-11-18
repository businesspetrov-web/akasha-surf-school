<!-- app/components/shared/AppIcon.vue -->
<!-- Renders a lucide icon by name (sports and nav store icon names as data). Only the icons listed
     here are bundled — add a name to ICONS before using it. -->
<script setup lang="ts">
import { computed, type Component } from "vue"
import {
  Anchor, Bell, CalendarRange, ChartColumn, ClipboardList, Coffee, Droplets, Fish, Flower2, Laptop, LayoutDashboard,
  PartyPopper, Receipt, Sailboat, Settings, Ship, Sun, Umbrella, Users, Wallet, Waves, Circle,
  ClipboardPen, Plane, ListTodo, ClipboardCheck, ReceiptText, UserCog, Package,
} from "lucide-vue-next"

const ICONS: Record<string, Component> = {
  Anchor, Bell, CalendarRange, ChartColumn, ClipboardList, Coffee, Droplets, Fish, Flower2, Laptop, LayoutDashboard,
  PartyPopper, Receipt, Sailboat, Settings, Ship, Sun, Umbrella, Users, Wallet, Waves,
  ClipboardPen, Plane, ListTodo, ClipboardCheck, ReceiptText, UserCog, Package,
}
const props = defineProps<{ name: string }>()
const icon = computed(() => ICONS[props.name] ?? Circle)
</script>

<template>
  <component :is="icon" />
</template>
