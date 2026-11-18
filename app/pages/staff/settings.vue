<!-- app/pages/staff/settings.vue -->
<!-- Manager settings: season & online booking, prices, fees, inventory, instructors, café menu,
     client visibility, expense categories, demo clock and reset. Release 2: sports & levels, payment
     methods (+ rental deposit), language & time zone, instructor access. -->
<script setup lang="ts">
import { ref } from "vue"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useI18n } from "@/composables/useI18n"

definePageMeta({ layout: "staff" })

const { t } = useI18n()
const TABS = ["season", "sports", "prices", "fees", "payments", "inventory", "instructors", "access", "menu", "locale", "visibility", "categories", "demo"] as const
const tab = ref<(typeof TABS)[number]>("season")
</script>

<template>
  <div class="space-y-5">
    <PageHeader :title="t('settings.pageTitle')" :description="t('settings.pageDesc')" />
    <Tabs v-model="tab" class="space-y-4">
      <div class="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        <TabsList class="w-max">
          <TabsTrigger v-for="k in TABS" :key="k" :value="k">{{ t(`settings.tab.${k}`) }}</TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="season"><SeasonSettings /></TabsContent>
      <TabsContent value="prices"><PriceSettings /></TabsContent>
      <TabsContent value="fees"><FeeSettings /></TabsContent>
      <TabsContent value="inventory"><InventorySettings /></TabsContent>
      <TabsContent value="instructors"><InstructorSettings /></TabsContent>
      <TabsContent value="menu"><MenuSettings /></TabsContent>
      <TabsContent value="visibility"><GeneralSettings section="visibility" /></TabsContent>
      <TabsContent value="categories"><GeneralSettings section="categories" /></TabsContent>
      <TabsContent value="demo"><GeneralSettings section="demo" /></TabsContent>
      <TabsContent value="sports"><SportSettings /></TabsContent>
      <TabsContent value="payments"><PaymentMethodSettings /></TabsContent>
      <TabsContent value="locale"><LocaleSettings /></TabsContent>
      <TabsContent value="access"><AccessSettings /></TabsContent>
    </Tabs>
  </div>
</template>
