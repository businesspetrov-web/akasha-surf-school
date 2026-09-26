<!-- app/layouts/default.vue -->
<!-- Public, client-facing site: phone-first, BG/EN. -->
<script setup lang="ts">
import { ref } from "vue"
import { Menu, User, X } from "lucide-vue-next"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"

const session = useSession()
const { t } = useI18n()
const open = ref(false)
const links = [
  { to: "/book", label: "site.navBook" },
  { to: "/umbrellas", label: "site.navUmbrellas" },
  { to: "/events", label: "site.navEvents" },
  { to: "/prices", label: "site.navPrices" },
]
</script>

<template>
  <div class="flex min-h-screen flex-col bg-background">
    <DemoBar />
    <header class="sticky top-0 z-40 border-b bg-background/90 backdrop-blur">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <NuxtLink to="/" class="text-brand-indigo" @click="open = false"><AkashaLogo :size="38" with-text /></NuxtLink>
        <nav class="hidden items-center gap-1 md:flex">
          <NuxtLink v-for="l in links" :key="l.to" :to="l.to" class="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground" active-class="!text-foreground bg-accent">
            {{ t(l.label) }}
          </NuxtLink>
        </nav>
        <div class="flex items-center gap-2">
          <LangSwitch />
          <NuxtLink v-if="session.isClient" to="/account" class="hidden items-center gap-1.5 rounded-md bg-brand-indigo px-3 py-2 text-sm font-semibold text-white sm:inline-flex">
            <User class="size-4" />{{ session.client?.firstName }}
          </NuxtLink>
          <NuxtLink v-else-if="session.isStaff" to="/staff" class="hidden rounded-md bg-brand-indigo px-3 py-2 text-sm font-semibold text-white sm:inline-flex">{{ t("site.toStaff") }}</NuxtLink>
          <NuxtLink v-else to="/login" class="hidden rounded-md border px-3 py-2 text-sm font-semibold sm:inline-flex">{{ t("common.login") }}</NuxtLink>
          <button type="button" class="rounded-md p-2 md:hidden" :aria-label="t('common.more')" @click="open = !open">
            <component :is="open ? X : Menu" class="size-5" />
          </button>
        </div>
      </div>
      <nav v-if="open" class="border-t px-4 py-2 md:hidden">
        <NuxtLink v-for="l in links" :key="l.to" :to="l.to" class="block rounded-md px-3 py-2.5 text-sm font-medium" @click="open = false">{{ t(l.label) }}</NuxtLink>
        <NuxtLink :to="session.isClient ? '/account' : session.isStaff ? '/staff' : '/login'" class="block rounded-md px-3 py-2.5 text-sm font-semibold text-primary" @click="open = false">
          {{ session.isClient ? t("site.myAccount") : session.isStaff ? t("site.toStaff") : t("common.login") }}
        </NuxtLink>
      </nav>
    </header>
    <main class="flex-1">
      <slot />
    </main>
    <footer class="mt-16 bg-brand-indigo text-white/80">
      <div class="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-3">
        <div>
          <AkashaLogo :size="44" with-text class="text-white" />
          <p class="mt-3 text-sm">{{ t("site.footerTagline") }}</p>
        </div>
        <div class="text-sm">
          <p class="font-semibold text-white">{{ t("site.footerBases") }}</p>
          <p class="mt-2">Перла, Приморско · Силистар</p>
          <p>{{ t("site.footerSeason") }}</p>
        </div>
        <div class="text-sm">
          <p class="font-semibold text-white">{{ t("site.footerContact") }}</p>
          <p class="mt-2">+359 888 000 000 · hello@akasha.demo</p>
          <p class="mt-1 text-xs text-white/60">{{ t("site.footerPay") }}</p>
        </div>
      </div>
    </footer>
  </div>
</template>
