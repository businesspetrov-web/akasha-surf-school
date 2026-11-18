<!-- app/components/staff/registrations/ShareFormCard.vue -->
<!-- The shareable link of the public registration form (/register): copy it into WhatsApp, Viber,
     an e-mail or a booking confirmation, or open it on the reception tablet. -->
<script setup lang="ts">
import { computed } from "vue"
import { useRouter } from "vue-router"
import { toast } from "vue-sonner"
import { Copy, ExternalLink, Share2 } from "lucide-vue-next"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/composables/useI18n"

const router = useRouter()
const { t } = useI18n()
const url = computed(() => `${window.location.origin}${router.resolve("/register").href}`)

async function copy(): Promise<void> {
  try {
    await navigator.clipboard.writeText(url.value)
    toast.success(t("reg.share.copied"))
  } catch {
    toast.error(t("reg.share.copyFailed"))
  }
}
</script>

<template>
  <Card class="gap-3 p-4">
    <div class="flex items-start gap-3">
      <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/12 text-primary"><Share2 class="size-4" /></span>
      <div class="min-w-0">
        <p class="text-sm font-semibold">{{ t("reg.share.title") }}</p>
        <p class="text-xs text-muted-foreground">{{ t("reg.share.text") }}</p>
      </div>
    </div>
    <code class="block truncate rounded-md border bg-muted/50 px-2.5 py-2 text-xs">{{ url }}</code>
    <div class="grid grid-cols-2 gap-2">
      <Button size="sm" @click="copy"><Copy class="size-4" />{{ t("reg.share.copy") }}</Button>
      <Button size="sm" variant="outline" as-child>
        <a :href="url" target="_blank" rel="noopener"><ExternalLink class="size-4" />{{ t("reg.share.open") }}</a>
      </Button>
    </div>
  </Card>
</template>
