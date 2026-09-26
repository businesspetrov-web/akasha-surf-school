<!-- app/components/site/SiteWaiver.vue -->
<!-- The season waiver (adult, or the child waiver signed by the parent): the text, an agreement
     checkbox and "Sign" → signWaiver. Signed once per season, same text for every sport. -->
<script setup lang="ts">
import { computed, ref } from "vue"
import { CheckCircle2, FileSignature } from "lucide-vue-next"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { hasWaiver, signWaiver } from "@/lib/domain/clients"

const props = defineProps<{ clientId: string }>()
const emit = defineEmits<{ (e: "signed"): void }>()

const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, stampShort } = useI18n()

const client = computed(() => dbs.db.clients.find((c) => c.id === props.clientId))
const isChild = computed(() => !!client.value?.parentId)
const signed = computed(() => hasWaiver(dbs.db, props.clientId))
const waiver = computed(() => dbs.db.waivers.find((w) => w.clientId === props.clientId && w.season === dbs.db.settings.season))
const agree = ref(false)
const fullName = computed(() => (client.value ? `${client.value.firstName} ${client.value.lastName}` : ""))
const signer = computed(() => session.client ? `${session.client.firstName} ${session.client.lastName}` : "")
const paragraphs = computed(() => {
  const kind = isChild.value ? "child" : "adult"
  return [1, 2, 3, 4, 5, 6].map((i) => t(`wv.${kind}.p${i}`, { name: fullName.value, parent: signer.value, season: dbs.db.settings.season }))
})

function sign(): void {
  if (!agree.value) return
  const w = run((db, actor) => signWaiver(db, actor, props.clientId, session.lang), "wv.signedToast")
  if (w) emit("signed")
}
</script>

<template>
  <div class="rounded-xl border bg-card">
    <div class="flex items-center gap-3 border-b px-4 py-3">
      <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-indigo/10 text-brand-indigo">
        <FileSignature class="size-4.5" />
      </span>
      <div class="min-w-0">
        <p class="truncate text-sm font-semibold">{{ isChild ? t("wv.childTitle") : t("wv.adultTitle") }} {{ dbs.db.settings.season }}</p>
        <p class="truncate text-xs text-muted-foreground">{{ fullName }}</p>
      </div>
    </div>

    <div v-if="signed" class="flex items-center gap-2 px-4 py-4 text-sm text-success">
      <CheckCircle2 class="size-5 shrink-0" />
      <span>{{ t("wv.signedOn", { at: waiver ? stampShort(waiver.signedAt) : "" }) }}</span>
    </div>
    <template v-else>
      <div class="max-h-60 space-y-2 overflow-y-auto px-4 py-3 text-[13px] leading-relaxed text-muted-foreground">
        <p v-for="(p, i) in paragraphs" :key="i">{{ p }}</p>
      </div>
      <div class="space-y-3 border-t px-4 py-3">
        <label class="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox v-model="agree" class="mt-0.5" />
          <span>{{ isChild ? t("wv.agreeChild", { name: fullName }) : t("wv.agree") }}</span>
        </label>
        <Button class="h-10 w-full sm:w-auto" :disabled="!agree" @click="sign">
          <FileSignature class="size-4" />{{ t("wv.sign") }}
        </Button>
      </div>
    </template>
  </div>
</template>
