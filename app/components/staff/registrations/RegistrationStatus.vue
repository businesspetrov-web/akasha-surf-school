<!-- app/components/staff/registrations/RegistrationStatus.vue -->
<!-- Status badge of a registration (pending / approved / linked / rejected) on top of StatusPill. -->
<script setup lang="ts">
import type { Registration } from "@/types/domain"
import StatusPill from "@/components/shared/StatusPill.vue"
import { useI18n } from "@/composables/useI18n"

defineProps<{ status: Registration["status"] }>()
const { t } = useI18n()
const TONE = { pending: "amber", approved: "green", linked: "teal", rejected: "slate" } as const
</script>

<template>
  <StatusPill :status="status" :label="t(`reg.status.${status}`)" :tone="TONE[status]" />
</template>
