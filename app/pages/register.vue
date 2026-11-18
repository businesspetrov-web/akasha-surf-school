<!-- app/pages/register.vue -->
<!-- The school's shareable registration form (public, no login): the visitor fills in his data,
     stay, sports, children, signs the season waiver with a drawn signature; reception reviews it in
     /staff/registrations. -->
<script setup lang="ts">
import { ref } from "vue"
import type { Registration } from "@/types/domain"
import { useI18n } from "@/composables/useI18n"
import RegisterForm from "@/components/register/RegisterForm.vue"
import RegisterDone from "@/components/register/RegisterDone.vue"

definePageMeta({ layout: "default" })

const { t } = useI18n()
const done = ref<Registration | null>(null)
const formKey = ref(0)

function submitted(r: Registration): void {
  done.value = r
  window.scrollTo({ top: 0, behavior: "smooth" })
}
function again(): void {
  done.value = null
  formKey.value += 1
}
</script>

<template>
  <div class="relative">
    <div class="bg-gradient-to-b from-brand-indigo to-brand-indigo/90 text-white">
      <div class="mx-auto max-w-2xl px-4 pb-14 pt-8">
        <p class="text-xs font-semibold uppercase tracking-[0.2em] text-brand-sun">{{ t("reg.eyebrow") }}</p>
        <h1 class="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{{ t("reg.title") }}</h1>
        <p class="mt-1 text-sm text-white/75">{{ t("reg.subtitle") }}</p>
      </div>
      <SiteWave class="-mt-10 text-background" back="#2bb3b1" />
    </div>
    <div class="mx-auto -mt-4 max-w-2xl px-4 pb-10">
      <RegisterDone v-if="done" :registration="done" @again="again" />
      <RegisterForm v-else :key="formKey" @submitted="submitted" />
    </div>
  </div>
</template>
