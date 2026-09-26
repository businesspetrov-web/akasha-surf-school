<!-- app/pages/staff/bookings.vue -->
<!-- Every booking (lessons + rentals) with filters, a detail sheet with the same actions as the day
     board, and an Excel export of exactly what the filters show. Reception sees its own base. -->
<script setup lang="ts">
import { computed, reactive, ref } from "vue"
import { CalendarPlus, ClipboardList, Download, FilterX, Search } from "lucide-vue-next"
import * as XLSX from "xlsx"
import type { Booking, BookingStatus, PaidBy, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { clientName, money as round, today } from "@/lib/domain/core"
import { SPORT_COLOR, instructorOfBooking } from "@/lib/domain/schedule"
import { addDays } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import PageHeader from "@/components/app/PageHeader.vue"
import EmptyState from "@/components/app/EmptyState.vue"
import StatusPill from "@/components/shared/StatusPill.vue"
import AppIcon from "@/components/shared/AppIcon.vue"
import BookingDetailSheet from "@/components/staff/booking/BookingDetailSheet.vue"
import StaffNewBookingDialog from "@/components/staff/booking/StaffNewBookingDialog.vue"

definePageMeta({ layout: "staff" })

const dbs = useDb()
const me = useSession()
const { t, L, eur, dateShort } = useI18n()

const baseLocked = computed(() => me.role === "reception")
const STATUSES: BookingStatus[] = ["booked", "completed", "cancelled", "no_show"]
const PAID: PaidBy[] = ["online", "package", "credit", "cash", "multisport", "unpaid"]
const SOURCES: Booking["source"][] = ["online", "reception", "phone"]

function defaults() {
  const d = today(dbs.db)
  return { from: d, to: addDays(d, 7), base: "current", kind: "all", sport: "all", status: "all", paid: "all", source: "all", q: "" }
}
const f = reactive(defaults())
function reset(): void {
  Object.assign(f, defaults())
}
const limit = ref(100)

const baseFilter = computed(() => (baseLocked.value || f.base === "current" ? me.baseId : f.base === "all" ? null : f.base))
const rows = computed(() => {
  const q = f.q.trim().toLowerCase()
  return dbs.db.bookings
    .filter((b) => {
      if (f.from && b.date < f.from) return false
      if (f.to && b.date > f.to) return false
      if (baseFilter.value && b.baseId !== baseFilter.value) return false
      if (f.kind !== "all" && b.kind !== f.kind) return false
      if (f.sport !== "all" && b.sportId !== f.sport) return false
      if (f.status !== "all" && b.status !== f.status) return false
      if (f.paid !== "all" && b.paidBy !== f.paid) return false
      if (f.source !== "all" && b.source !== f.source) return false
      if (q) {
        const hay = `${b.code} ${clientName(dbs.db, b.clientId)} ${b.participants.map((p) => p.name).join(" ")}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start) || a.code.localeCompare(b.code))
})
const shown = computed(() => rows.value.slice(0, limit.value))
const totals = computed(() => {
  const live = rows.value.filter((b) => b.status !== "cancelled")
  return { count: rows.value.length, seats: live.reduce((n, b) => n + b.seats, 0), price: round(live.reduce((n, b) => n + b.price, 0)), unpaid: live.filter((b) => b.paidBy === "unpaid").length }
})

const sportName = (id: SportId): string => L(dbs.db.sports.find((s) => s.id === id)?.name)
function typeOf(b: Booking): string {
  if (b.kind === "rental") return b.durationMin === null ? t("sc.rental.open") : t("sc.kind.rental")
  const s = b.sessionId ? dbs.db.sessions.find((x) => x.id === b.sessionId) : undefined
  return s ? t(`type.${s.type}`) : "—"
}

function exportXlsx(): void {
  const data = rows.value.map((b) => ({
    [t("sc.col.code")]: b.code,
    [t("common.date")]: dateShort(b.date),
    [t("common.time")]: b.start,
    [t("common.base")]: L(dbs.db.bases.find((x) => x.id === b.baseId)?.name),
    [t("common.client")]: clientName(dbs.db, b.clientId),
    [t("common.sport")]: sportName(b.sportId),
    [t("common.level")]: t(`level.${b.level}`),
    [t("sc.book.type")]: typeOf(b),
    [t("common.instructor")]: instructorOfBooking(dbs.db, b)?.name ?? "",
    [t("sc.book.seats")]: b.seats,
    [t("common.price")]: b.price,
    [t("sc.col.paidBy")]: t(`paid.${b.paidBy}`),
    [t("common.status")]: t(`status.${b.status}`),
    [t("sc.col.source")]: t(`sc.source.${b.source}`),
  }))
  const ws = XLSX.utils.json_to_sheet(data)
  ws["!cols"] = [10, 11, 7, 18, 24, 14, 12, 12, 20, 7, 9, 16, 12, 12].map((wch) => ({ wch }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, t("nav.bookings").slice(0, 31))
  XLSX.writeFile(wb, `akasha-bookings-${f.from}_${f.to}.xlsx`)
}

const bookingId = ref<string | null>(null)
const sheetOpen = ref(false)
function open(b: Booking): void {
  bookingId.value = b.id
  sheetOpen.value = true
}
const newOpen = ref(false)
</script>

<template>
  <div class="space-y-4">
    <PageHeader :title="t('nav.bookings')" :description="t('sc.bookings.desc')">
      <template #actions>
        <Button variant="outline" :disabled="!rows.length" @click="exportXlsx"><Download />{{ t("common.exportExcel") }}</Button>
        <Button @click="newOpen = true"><CalendarPlus />{{ t("sc.book.title") }}</Button>
      </template>
    </PageHeader>

    <!-- filters -->
    <Card class="gap-0 p-3">
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        <div class="col-span-2 space-y-1 sm:col-span-4 lg:col-span-2">
          <Label for="bk-q" class="text-xs">{{ t("common.search") }}</Label>
          <div class="relative">
            <Search class="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input id="bk-q" v-model="f.q" class="pl-8" :placeholder="t('sc.bookings.searchPh')" />
          </div>
        </div>
        <div class="space-y-1">
          <Label for="bk-from" class="text-xs">{{ t("common.from") }}</Label>
          <Input id="bk-from" v-model="f.from" type="date" />
        </div>
        <div class="space-y-1">
          <Label for="bk-to" class="text-xs">{{ t("common.to") }}</Label>
          <Input id="bk-to" v-model="f.to" type="date" />
        </div>
        <div class="space-y-1">
          <Label class="text-xs">{{ t("common.base") }}</Label>
          <Select v-model="f.base" :disabled="baseLocked">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="current">{{ L(dbs.db.bases.find((b) => b.id === me.baseId)?.name) }}</SelectItem>
              <template v-if="!baseLocked">
                <SelectItem value="all">{{ t("common.all") }}</SelectItem>
                <SelectItem v-for="b in dbs.db.bases.filter((x) => x.id !== me.baseId)" :key="b.id" :value="b.id">{{ L(b.name) }}</SelectItem>
              </template>
            </SelectContent>
          </Select>
        </div>
        <div class="space-y-1">
          <Label class="text-xs">{{ t("common.sport") }}</Label>
          <Select v-model="f.sport">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("common.all") }}</SelectItem>
              <SelectItem v-for="s in dbs.db.sports" :key="s.id" :value="s.id">{{ L(s.name) }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="space-y-1">
          <Label class="text-xs">{{ t("common.status") }}</Label>
          <Select v-model="f.status">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("common.all") }}</SelectItem>
              <SelectItem v-for="s in STATUSES" :key="s" :value="s">{{ t(`status.${s}`) }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="space-y-1">
          <Label class="text-xs">{{ t("sc.col.paidBy") }}</Label>
          <Select v-model="f.paid">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("common.all") }}</SelectItem>
              <SelectItem v-for="p in PAID" :key="p" :value="p">{{ t(`paid.${p}`) }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="space-y-1">
          <Label class="text-xs">{{ t("sc.col.source") }}</Label>
          <Select v-model="f.source">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("common.all") }}</SelectItem>
              <SelectItem v-for="s in SOURCES" :key="s" :value="s">{{ t(`sc.source.${s}`) }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="space-y-1">
          <Label class="text-xs">{{ t("sc.col.kind") }}</Label>
          <Select v-model="f.kind">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{{ t("common.all") }}</SelectItem>
              <SelectItem value="lesson">{{ t("sc.kind.lessons") }}</SelectItem>
              <SelectItem value="rental">{{ t("sc.kind.rentals") }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div class="col-span-2 flex items-end sm:col-span-1">
          <Button variant="ghost" class="w-full" @click="reset"><FilterX />{{ t("sc.bookings.reset") }}</Button>
        </div>
      </div>
    </Card>

    <!-- summary -->
    <div class="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
      <span>{{ t("sc.bookings.count", { n: totals.count }) }}</span>
      <span>{{ t("sc.bookings.seats", { n: totals.seats }) }}</span>
      <span>{{ t("sc.bookings.value") }}: <b class="text-foreground">{{ eur(totals.price) }}</b></span>
      <span v-if="totals.unpaid" class="text-warning-foreground">{{ t("sc.bookings.unpaid", { n: totals.unpaid }) }}</span>
    </div>

    <EmptyState v-if="!rows.length" :icon="ClipboardList" :title="t('sc.bookings.empty')" :description="t('sc.bookings.emptyHint')" />
    <div v-else class="rounded-lg border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{{ t("sc.col.code") }}</TableHead>
            <TableHead>{{ t("sc.col.when") }}</TableHead>
            <TableHead>{{ t("common.client") }}</TableHead>
            <TableHead>{{ t("common.sport") }}</TableHead>
            <TableHead class="hidden xl:table-cell">{{ t("common.level") }}</TableHead>
            <TableHead class="hidden lg:table-cell">{{ t("sc.book.type") }}</TableHead>
            <TableHead class="hidden xl:table-cell">{{ t("common.instructor") }}</TableHead>
            <TableHead class="text-right">{{ t("sc.col.seatsShort") }}</TableHead>
            <TableHead class="text-right">{{ t("common.price") }}</TableHead>
            <TableHead>{{ t("sc.col.paidBy") }}</TableHead>
            <TableHead>{{ t("common.status") }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow v-for="b in shown" :key="b.id" :class="cn('cursor-pointer', b.status === 'cancelled' && 'opacity-60')" @click="open(b)">
            <TableCell class="whitespace-nowrap font-medium">
              {{ b.code }}
              <span v-if="b.instructorChosen && !b.instructorConfirmed && b.status === 'booked'" class="ml-1 rounded bg-warning/25 px-1 text-[10px] font-semibold text-warning-foreground" :title="t('sc.flag.toConfirm')">!</span>
            </TableCell>
            <TableCell class="whitespace-nowrap tabular-nums">{{ dateShort(b.date).slice(0, 5) }} {{ b.start }}</TableCell>
            <TableCell class="max-w-[180px] truncate">{{ clientName(dbs.db, b.clientId) }}</TableCell>
            <TableCell class="whitespace-nowrap">
              <span class="inline-flex items-center gap-1.5"><AppIcon :name="dbs.db.sports.find((s) => s.id === b.sportId)?.icon ?? ''" class="size-3.5" :style="{ color: SPORT_COLOR[b.sportId] }" />{{ sportName(b.sportId) }}</span>
            </TableCell>
            <TableCell class="hidden xl:table-cell">{{ t(`level.${b.level}`) }}</TableCell>
            <TableCell class="hidden whitespace-nowrap lg:table-cell">{{ typeOf(b) }}</TableCell>
            <TableCell class="hidden max-w-[150px] truncate xl:table-cell">{{ instructorOfBooking(dbs.db, b)?.name ?? "—" }}</TableCell>
            <TableCell class="text-right tabular-nums">{{ b.seats }}</TableCell>
            <TableCell class="text-right tabular-nums">{{ eur(b.price) }}</TableCell>
            <TableCell><StatusPill :status="b.paidBy" /></TableCell>
            <TableCell><StatusPill :status="b.status" /></TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <div v-if="rows.length > limit" class="border-t p-2 text-center">
        <Button variant="ghost" size="sm" @click="limit += 100">{{ t("sc.showMore", { n: rows.length - limit }) }}</Button>
      </div>
    </div>

    <BookingDetailSheet v-model:open="sheetOpen" :booking-id="bookingId" />
    <StaffNewBookingDialog v-model:open="newOpen" @created="(b) => open(b)" />
  </div>
</template>
