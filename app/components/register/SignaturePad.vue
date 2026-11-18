<!-- app/components/register/SignaturePad.vue -->
<!-- A drawn signature on a 400×150 canvas (mouse, pen and touch via pointer events) with a clear
     button. v-model = PNG data URL ("" while empty). The canvas scales to the container width. -->
<script setup lang="ts">
import { onMounted, ref } from "vue"
import { Eraser, PenLine } from "lucide-vue-next"
import { Button } from "@/components/ui/button"
import { useI18n } from "@/composables/useI18n"

const model = defineModel<string>({ default: "" })
defineProps<{ invalid?: boolean }>()
const { t } = useI18n()

const W = 400
const H = 150
const canvas = ref<HTMLCanvasElement | null>(null)
let ctx: CanvasRenderingContext2D | null = null
let drawing = false
let last: { x: number; y: number } | null = null
let moved = false

onMounted(() => {
  ctx = canvas.value?.getContext("2d") ?? null
  if (!ctx) return
  ctx.lineWidth = 2.6
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.strokeStyle = "#1e1b4b"
})

function point(e: PointerEvent): { x: number; y: number } {
  const r = canvas.value!.getBoundingClientRect()
  return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
}

function down(e: PointerEvent): void {
  if (!ctx || !canvas.value) return
  e.preventDefault()
  canvas.value.setPointerCapture(e.pointerId)
  drawing = true
  moved = false
  last = point(e)
  ctx.beginPath()
  ctx.arc(last.x, last.y, 1.2, 0, Math.PI * 2)
  ctx.fillStyle = "#1e1b4b"
  ctx.fill()
}

function move(e: PointerEvent): void {
  if (!drawing || !ctx || !last) return
  e.preventDefault()
  const p = point(e)
  ctx.beginPath()
  ctx.moveTo(last.x, last.y)
  ctx.lineTo(p.x, p.y)
  ctx.stroke()
  last = p
  moved = true
}

function up(): void {
  if (!drawing) return
  drawing = false
  last = null
  // A single tap is not a signature; keep the dot but require a stroke.
  if (moved || model.value) model.value = canvas.value?.toDataURL("image/png") ?? ""
}

function clear(): void {
  ctx?.clearRect(0, 0, W, H)
  model.value = ""
}
</script>

<template>
  <div class="space-y-2">
    <div :class="['relative overflow-hidden rounded-xl border-2 border-dashed bg-white', invalid ? 'border-destructive/60' : 'border-border']">
      <canvas
        ref="canvas"
        :width="W"
        :height="H"
        class="block aspect-[8/3] w-full cursor-crosshair touch-none select-none"
        :aria-label="t('reg.signatureAria')"
        role="img"
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @pointerleave="up"
      />
      <div v-if="!model" class="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-slate-400">
        <PenLine class="size-4" />{{ t("reg.signatureHint") }}
      </div>
      <div class="pointer-events-none absolute inset-x-6 bottom-7 border-b border-slate-300" />
    </div>
    <div class="flex justify-end">
      <Button type="button" variant="ghost" size="sm" :disabled="!model" @click="clear"><Eraser class="size-4" />{{ t("reg.signatureClear") }}</Button>
    </div>
  </div>
</template>
