<!-- app/components/register/RegisterDone.vue -->
<!-- Thank-you screen after a registration: what happens next (the school reviews it, then an
     e-mail), a summary, and links to book or register someone else. -->
<script setup lang="ts">
import { CheckCircle2, Mail } from "lucide-vue-next"
import type { Registration } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/composables/useI18n"

defineProps<{ registration: Registration }>()
defineEmits<{ again: [] }>()
const { t, dateShort } = useI18n()
</script>

<template>
  <div class="rounded-2xl border bg-card p-6 text-center sm:p-10">
    <div class="mx-auto flex size-16 items-center justify-center rounded-full bg-success/12 text-success">
      <CheckCircle2 class="size-8" />
    </div>
    <h2 class="mt-4 text-xl font-bold">{{ t("reg.doneTitle", { name: registration.firstName }) }}</h2>
    <p class="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{{ t("reg.doneText") }}</p>
    <p class="mx-auto mt-4 inline-flex max-w-full items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
      <Mail class="size-4 shrink-0 text-primary" /><span class="truncate">{{ registration.email }}</span>
    </p>
    <dl class="mx-auto mt-5 grid max-w-sm grid-cols-2 gap-x-4 gap-y-1 text-left text-sm">
      <template v-if="registration.stayFrom">
        <dt class="text-muted-foreground">{{ t("reg.stay") }}</dt>
        <dd class="text-right font-medium">{{ dateShort(registration.stayFrom) }} – {{ dateShort(registration.stayTo ?? "") }}</dd>
      </template>
      <dt class="text-muted-foreground">{{ t("reg.lessonsWanted") }}</dt>
      <dd class="text-right font-medium">{{ registration.lessonsWanted }}</dd>
      <template v-if="registration.children.length">
        <dt class="text-muted-foreground">{{ t("reg.secChildren") }}</dt>
        <dd class="text-right font-medium">{{ registration.children.length }}</dd>
      </template>
    </dl>
    <div class="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
      <Button as-child><NuxtLink to="/book">{{ t("site.navBook") }}</NuxtLink></Button>
      <Button variant="outline" @click="$emit('again')">{{ t("reg.another") }}</Button>
    </div>
  </div>
</template>
