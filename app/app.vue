<!-- app/app.vue -->
<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <Toaster class="pointer-events-auto" position="top-right" rich-colors close-button />
</template>

<script setup lang="ts">
import { watchEffect } from "vue"
import { Toaster } from "@/components/ui/sonner"
import { useSession } from "@/stores/session"
import "vue-sonner/style.css"

const session = useSession()
watchEffect(() => {
  document.documentElement.lang = session.lang
})
</script>
