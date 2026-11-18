<!-- app/components/shared/ContactButtons.vue -->
<!-- WhatsApp / Viber / call (/ e-mail) buttons for a client. Each is a plain link that opens in a new
     tab only when staff click it — nothing is ever opened automatically. The WhatsApp text is a
     greeting in the client's own language (or `message` when given). Without a phone the buttons are
     disabled with a tooltip. -->
<script setup lang="ts">
import { computed } from "vue"
import { Mail, MessageCircle, Phone, PhoneCall } from "lucide-vue-next"
import type { Lang } from "@/types/domain"
import { translate } from "@/i18n"
import { useI18n } from "@/composables/useI18n"
import { cn } from "@/lib/utils"
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"

const props = withDefaults(
  defineProps<{
    phone: string | null | undefined
    name?: string
    message?: string
    email?: string | null
    lang?: Lang // the client's language, for the greeting
    size?: "sm" | "xs"
    labels?: boolean // show the text next to the icons (default: only from sm up)
  }>(),
  { size: "sm", labels: undefined },
)

const { t } = useI18n()

// "+359 888 123 456" → "359888123456"; a local "0888…" number becomes "359888…".
const digits = computed(() => {
  let d = (props.phone ?? "").replace(/\D/g, "")
  if (d.startsWith("00")) d = d.slice(2)
  else if (d.startsWith("0") && d.length >= 9) d = `359${d.slice(1)}`
  return d.length >= 8 ? d : ""
})
const greeting = computed(() => {
  if (props.message) return props.message
  const first = props.name?.trim().split(/\s+/)[0]
  return translate(props.lang ?? "bg", "fu.contact.greeting", { name: first ? `, ${first}` : "" })
})

const links = computed(() => [
  { key: "whatsapp", icon: MessageCircle, label: t("fu.contact.whatsapp"), href: digits.value ? `https://wa.me/${digits.value}?text=${encodeURIComponent(greeting.value)}` : null, tip: t("fu.contact.noPhone"), tone: "text-[#1f9d55]" },
  { key: "viber", icon: Phone, label: t("fu.contact.viber"), href: digits.value ? `viber://chat?number=%2B${digits.value}` : null, tip: t("fu.contact.noPhone"), tone: "text-[#7360f2]" },
  { key: "call", icon: PhoneCall, label: t("fu.contact.call"), href: digits.value ? `tel:+${digits.value}` : null, tip: t("fu.contact.noPhone"), tone: "text-primary" },
  ...(props.email !== undefined
    ? [{ key: "email", icon: Mail, label: t("fu.contact.email"), href: props.email ? `mailto:${props.email}` : null, tip: t("fu.contact.noEmail"), tone: "text-brand-indigo" }]
    : []),
])

const base = computed(() =>
  cn(
    "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-background font-medium whitespace-nowrap transition-colors",
    props.size === "xs" ? "h-7 px-2 text-xs [&_svg]:size-3.5" : "h-8 px-2.5 text-sm [&_svg]:size-4",
  ),
)
const labelClass = computed(() => (props.labels === true ? "" : props.labels === false ? "sr-only" : "sr-only sm:not-sr-only"))
</script>

<template>
  <TooltipProvider :delay-duration="150">
    <div class="flex flex-wrap items-center gap-1.5">
      <template v-for="l in links" :key="l.key">
        <a
          v-if="l.href"
          :href="l.href"
          target="_blank"
          rel="noopener noreferrer"
          :class="cn(base, 'hover:bg-muted')"
          :aria-label="l.label"
          :title="l.label"
        >
          <component :is="l.icon" :class="l.tone" /><span :class="labelClass">{{ l.label }}</span>
        </a>
        <Tooltip v-else>
          <TooltipTrigger as-child>
            <span :class="cn(base, 'cursor-not-allowed opacity-50')" role="link" aria-disabled="true" tabindex="0" :aria-label="`${l.label} — ${l.tip}`">
              <component :is="l.icon" /><span :class="labelClass">{{ l.label }}</span>
            </span>
          </TooltipTrigger>
          <TooltipContent class="text-xs">{{ l.tip }}</TooltipContent>
        </Tooltip>
      </template>
    </div>
  </TooltipProvider>
</template>
