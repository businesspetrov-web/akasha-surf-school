<!-- app/components/staff/inventory/InventoryItemDialog.vue -->
<!-- Add / edit one inventory line: base, category, name, size, quantity, condition, the bookable
     pool it feeds (optional) and a note. Deleting is manager-only. -->
<script setup lang="ts">
import { computed, ref, watch } from "vue"
import { Trash2 } from "lucide-vue-next"
import type { BaseId, InventoryItem } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { useRun } from "@/composables/useRun"
import { addItem, CATEGORIES, CONDITIONS, removeItem, updateItem, type ItemInput } from "@/lib/domain/inventory"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"

const open = defineModel<boolean>("open", { default: false })
const props = defineProps<{ item: InventoryItem | null; baseId: BaseId }>()
const dbs = useDb()
const session = useSession()
const run = useRun()
const { t, L } = useI18n()

const NONE = "none"
const f = ref({ baseId: props.baseId as BaseId, poolId: NONE, category: "board" as InventoryItem["category"], name: "", size: "", qty: 1 as number | string, condition: "good" as InventoryItem["condition"], note: "" })
const isManager = computed(() => session.role === "manager")

watch(open, (v) => {
  if (!v) return
  const i = props.item
  f.value = i
    ? { baseId: i.baseId, poolId: i.poolId ?? NONE, category: i.category, name: i.name, size: i.size, qty: i.qty, condition: i.condition, note: i.note }
    : { baseId: props.baseId, poolId: NONE, category: "board", name: "", size: "", qty: 1, condition: "good", note: "" }
})
// A pool belongs to one base: changing the base unlinks a pool of the other base.
watch(
  () => f.value.baseId,
  (b) => {
    const p = dbs.db.pools.find((x) => x.id === f.value.poolId)
    if (p && p.baseId !== b) f.value.poolId = NONE
  },
)

const pools = computed(() => dbs.db.pools.filter((p) => p.baseId === f.value.baseId))
const poolLabel = (id: string) => {
  const p = dbs.db.pools.find((x) => x.id === id)
  return p ? `${t(`equip.${p.kind}`)}${p.tier ? ` · ${t(`rent.tierShort.${p.tier}`)}` : ""}` : ""
}
const qtyNum = computed(() => Number(f.value.qty))
const error = computed(() => {
  if (!f.value.name.trim()) return t("inv.nameRequired")
  if (f.value.qty === "" || !Number.isInteger(qtyNum.value) || qtyNum.value < 0 || qtyNum.value > 1000) return t("inv.qtyInvalid")
  return ""
})

function input(): ItemInput {
  return { ...f.value, poolId: f.value.poolId === NONE ? null : f.value.poolId, qty: qtyNum.value }
}
function save(): void {
  if (error.value) return
  const data = input()
  const id = props.item?.id
  const res = id ? run((db, actor) => updateItem(db, actor, id, data), "common.saved") : run((db, actor) => addItem(db, actor, data), "inv.added")
  if (res) open.value = false
}
const confirmDelete = ref(false)
function remove(): void {
  const id = props.item?.id
  if (!id) return
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  confirmDelete.value = false
  if (run((db, actor) => removeItem(db, actor, id), "inv.removed")) open.value = false
}
watch(open, () => (confirmDelete.value = false))
const chip = (on: boolean) => cn("h-9 flex-1 rounded-md border px-2 text-xs font-medium transition-colors", on ? "border-primary bg-primary/10 text-primary" : "hover:bg-accent")
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[92vh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>{{ item ? t("inv.editTitle") : t("inv.addTitle") }}</DialogTitle>
        <DialogDescription>{{ t("inv.dialogHelp") }}</DialogDescription>
      </DialogHeader>
      <form class="grid gap-4" @submit.prevent="save">
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <Label>{{ t("common.base") }}</Label>
            <Select v-model="f.baseId" :disabled="!isManager">
              <SelectTrigger class="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="b in dbs.db.bases" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("inv.category") }}</Label>
            <Select v-model="f.category">
              <SelectTrigger class="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem v-for="c in CATEGORIES" :key="c" :value="c">{{ t(`inv.cat.${c}`) }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div class="grid grid-cols-[1fr_7rem] gap-3">
          <div class="space-y-1.5">
            <Label for="inv-name">{{ t("common.name") }} *</Label>
            <Input id="inv-name" v-model="f.name" maxlength="60" :placeholder="t('inv.namePlaceholder')" />
          </div>
          <div class="space-y-1.5">
            <Label for="inv-size">{{ t("inv.size") }}</Label>
            <Input id="inv-size" v-model="f.size" maxlength="20" placeholder="8'0&quot;" />
          </div>
        </div>
        <div class="grid grid-cols-[7rem_1fr] gap-3">
          <div class="space-y-1.5">
            <Label for="inv-qty">{{ t("inv.qty") }} *</Label>
            <Input id="inv-qty" v-model="f.qty" type="number" min="0" step="1" inputmode="numeric" class="h-10" />
          </div>
          <div class="space-y-1.5">
            <Label>{{ t("inv.condition") }}</Label>
            <div class="flex gap-1.5">
              <button v-for="c in CONDITIONS" :key="c" type="button" :class="chip(f.condition === c)" @click="f.condition = c">{{ t(`inv.cond.${c}`) }}</button>
            </div>
          </div>
        </div>
        <div class="space-y-1.5">
          <Label class="flex items-center gap-1.5">{{ t("inv.pool") }} <InfoHint :text="t('inv.poolHint')" /></Label>
          <Select v-model="f.poolId">
            <SelectTrigger class="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem :value="NONE">{{ t("inv.noPool") }}</SelectItem>
              <SelectItem v-for="p in pools" :key="p.id" :value="p.id">{{ poolLabel(p.id) }}</SelectItem>
            </SelectContent>
          </Select>
          <p v-if="f.poolId !== NONE && f.condition === 'repair'" class="text-xs text-warning-foreground">{{ t("inv.repairNotBookable") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="inv-note">{{ t("common.notes") }} <span class="text-muted-foreground">({{ t("common.optional") }})</span></Label>
          <Input id="inv-note" v-model="f.note" maxlength="160" />
        </div>
        <p v-if="error && f.name" class="text-xs text-destructive">{{ error }}</p>
        <DialogFooter class="gap-2">
          <Button v-if="item && isManager" type="button" variant="ghost" class="text-destructive sm:mr-auto" @click="remove">
            <Trash2 class="size-4" />{{ confirmDelete ? t("inv.confirmDelete") : t("common.delete") }}
          </Button>
          <Button type="button" variant="outline" @click="open = false">{{ t("common.cancel") }}</Button>
          <Button type="submit" :disabled="!!error">{{ t("common.save") }}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
