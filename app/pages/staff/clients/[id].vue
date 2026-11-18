<!-- app/pages/staff/clients/[id].vue -->
<!-- Client profile for the team: data (edit), children / parent, season waiver (sign on the spot),
     level per sport and hidden staff notes (instructors too), packages, credits, standing discount and
     the tab (reception / manager only), full booking history, GDPR delete. -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue"
import { useRoute } from "vue-router"
import {
  Baby, CalendarPlus, EyeOff, FileCheck2, FileWarning, Pencil, Percent, Phone, Mail, Trash2, UserPlus, UserRound, NotebookPen, Package as PackageIcon, Ticket,
} from "lucide-vue-next"
import type { Booking, Client, Lang, Level, SportId } from "@/types/domain"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useRun } from "@/composables/useRun"
import { useI18n } from "@/composables/useI18n"
import { addNote, childrenOf, setDiscount, setLevel, signWaiver } from "@/lib/domain/clients"
import { today } from "@/lib/domain/core"
import { SPORT_COLOR, instructorOfBooking, seesMoney, seesPaidOf } from "@/lib/domain/schedule"
import { ageOn } from "@/lib/time"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogScrollContent, DialogTitle } from "@/components/ui/dialog"
import PageHeader from "@/components/app/PageHeader.vue"
import EmptyState from "@/components/app/EmptyState.vue"
import InfoHint from "@/components/app/InfoHint.vue"
import StatusPill from "@/components/shared/StatusPill.vue"
import AppIcon from "@/components/shared/AppIcon.vue"
import StaffClientFormDialog from "@/components/staff/clients/StaffClientFormDialog.vue"
import ClientTabCard from "@/components/staff/clients/ClientTabCard.vue"
import ClientStaysCard from "@/components/staff/stays/ClientStaysCard.vue"
import ClientFollowUps from "@/components/staff/followups/ClientFollowUps.vue"
import ContactButtons from "@/components/shared/ContactButtons.vue"
import ClientGdprDialog from "@/components/staff/clients/ClientGdprDialog.vue"
import BookingDetailSheet from "@/components/staff/booking/BookingDetailSheet.vue"
import StaffNewBookingDialog from "@/components/staff/booking/StaffNewBookingDialog.vue"

definePageMeta({ layout: "staff" })

const route = useRoute()
const dbs = useDb()
const me = useSession()
const run = useRun()
const { t, L, eur, dateShort, stampShort } = useI18n()

const id = computed(() => String(route.params.id))
const c = computed<Client | undefined>(() => dbs.db.clients.find((x) => x.id === id.value && !x.deleted))
const money = computed(() => seesMoney(me.role))
const d = computed(() => today(dbs.db))
const age = computed(() => (c.value ? ageOn(c.value.birthDate, d.value) : 0))
const parent = computed(() => (c.value?.parentId ? dbs.db.clients.find((x) => x.id === c.value!.parentId) : undefined))
const kids = computed(() => (c.value ? childrenOf(dbs.db, c.value.id) : []))
const waiver = computed(() => dbs.db.waivers.find((w) => w.clientId === id.value && w.season === dbs.db.settings.season))
const lessonSports = computed(() => dbs.db.sports.filter((s) => s.lesson && !s.flatPrice))
const packages = computed(() => dbs.db.packages.filter((p) => p.clientId === id.value).sort((a, b) => b.purchasedOn.localeCompare(a.purchasedOn)))
const credits = computed(() => dbs.db.credits.filter((x) => x.clientId === id.value).sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
const history = computed(() =>
  dbs.db.bookings
    .filter((b) => b.clientId === id.value || b.participants.some((p) => p.clientId === id.value))
    .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start)),
)
const historyLimit = ref(25)
const sportName = (sid: string): string => L(dbs.db.sports.find((s) => s.id === sid)?.name)
function sessionOf(b: Booking) {
  return b.sessionId ? dbs.db.sessions.find((s) => s.id === b.sessionId) : undefined
}
function pkgState(p: (typeof packages.value)[number]): "active" | "expired" | "used" {
  if (p.usedHours >= p.hours) return "used"
  return p.validUntil < d.value ? "expired" : "active"
}

// edit / children
const editOpen = ref(false)
const childOpen = ref(false)
const gdprOpen = ref(false)
const newOpen = ref(false)

// waiver
const waiverLang = ref<Lang>("bg")
watch(c, (x) => x && (waiverLang.value = x.lang), { immediate: true })
function sign(): void {
  run((db, actor) => signWaiver(db, actor, id.value, waiverLang.value), "sc.waiverSigned")
}

// levels
function changeLevel(sportId: SportId, level: Level): void {
  run((db, actor) => setLevel(db, actor, id.value, sportId, level), "sc.level.saved")
}

// notes
const note = ref("")
function saveNote(): void {
  if (!note.value.trim()) return
  if (run((db, actor) => addNote(db, actor, id.value, note.value))) note.value = ""
}

// standing discount
const discOpen = ref(false)
const disc = reactive({ kind: "percent" as "percent" | "amount", value: "", note: "" })
watch(discOpen, (o) => {
  if (!o) return
  const cur = c.value?.discount
  Object.assign(disc, { kind: cur?.kind ?? "percent", value: cur ? String(cur.value) : "", note: cur?.note ?? "" })
})
const discValue = computed(() => Number(disc.value.replace(",", ".")))
const discValid = computed(() => discValue.value > 0 && (disc.kind === "amount" || discValue.value <= 100))
function saveDiscount(): void {
  if (!discValid.value) return
  const dd = { kind: disc.kind, value: discValue.value, note: disc.note.trim() }
  if (run((db, actor) => setDiscount(db, actor, id.value, dd), "sc.discount.saved")) discOpen.value = false
}
function removeDiscount(): void {
  if (run((db, actor) => setDiscount(db, actor, id.value, null), "sc.discount.removed")) discOpen.value = false
}

// booking sheet
const bookingId = ref<string | null>(null)
const sheetOpen = ref(false)
function openBooking(b: Booking): void {
  bookingId.value = b.id
  sheetOpen.value = true
}
const LV_TONE: Record<string, string> = { beginner: "", intermediate: "border-info/40 text-info", advanced: "border-primary/50 text-primary" }
</script>

<template>
  <div v-if="!c" class="space-y-4">
    <PageHeader :title="t('nav.clients')" />
    <EmptyState :icon="UserRound" :title="t('client.notFound')">
      <Button variant="outline" as-child><NuxtLink to="/staff/clients">{{ t("common.back") }}</NuxtLink></Button>
    </EmptyState>
  </div>

  <div v-else class="space-y-5">
    <PageHeader :title="`${c.firstName} ${c.lastName}`" :eyebrow="t('nav.clients')">
      <template #actions>
        <Button v-if="money" variant="outline" @click="editOpen = true"><Pencil />{{ t("common.edit") }}</Button>
        <Button v-if="money" @click="newOpen = true"><CalendarPlus />{{ t("sc.book.title") }}</Button>
        <Button v-if="money" variant="ghost" class="text-destructive hover:bg-destructive/10 hover:text-destructive" @click="gdprOpen = true"><Trash2 />{{ t("sc.gdpr.button") }}</Button>
      </template>
    </PageHeader>

    <div class="-mt-2 flex flex-wrap gap-1.5">
      <StatusPill v-if="c.parentId" status="child" tone="amber" :label="t('sc.profile.child', { age })" />
      <StatusPill v-else status="age" tone="slate" :label="t('sc.profile.age', { age })" />
      <StatusPill status="lang" tone="slate" :label="c.lang.toUpperCase()" />
      <StatusPill v-if="waiver" status="w" tone="green" :label="t('sc.waiver.ok', { season: dbs.db.settings.season })" />
      <StatusPill v-else status="w" tone="amber" :label="t('sc.waiver.missing')" />
      <StatusPill v-if="c.noShows > 0" status="ns" tone="red" :label="t('sc.noShows', { n: c.noShows })" />
      <ContactButtons v-if="c.phone" :phone="c.phone" :name="c.firstName" :email="c.email" :lang="c.lang" size="sm" class="ml-auto" />
      <StatusPill v-if="money && c.discount" status="d" tone="violet" :label="t('sc.discount.badge', { v: c.discount.kind === 'percent' ? `${c.discount.value}%` : eur(c.discount.value) })" />
    </div>

    <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <!-- left column -->
      <div class="space-y-5">
        <Card class="gap-0 py-0">
          <CardHeader class="border-b px-4 py-3"><CardTitle class="text-base">{{ t("sc.profile.data") }}</CardTitle></CardHeader>
          <CardContent class="px-4 py-3">
            <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt class="text-muted-foreground"><Mail class="inline size-3.5" /></dt>
              <dd class="min-w-0 break-all">{{ c.email || "—" }}</dd>
              <dt class="text-muted-foreground"><Phone class="inline size-3.5" /></dt>
              <dd>{{ c.phone || "—" }}</dd>
              <dt class="text-muted-foreground">{{ t("sc.client.birthDate") }}</dt>
              <dd>{{ dateShort(c.birthDate) }}</dd>
              <dt class="text-muted-foreground">{{ t("sc.client.weight") }}</dt>
              <dd>{{ c.weightKg ? `${c.weightKg} kg` : "—" }}</dd>
              <dt class="text-muted-foreground">{{ t("sc.client.emergency") }}</dt>
              <dd>{{ c.emergencyContact || "—" }}</dd>
              <dt class="text-muted-foreground">{{ t("sc.profile.since") }}</dt>
              <dd>{{ dateShort(c.createdAt) }}</dd>
            </dl>
            <div v-if="parent" class="mt-3 rounded-md bg-muted/60 px-3 py-2 text-sm">
              {{ t("sc.profile.parent") }}:
              <NuxtLink :to="`/staff/clients/${parent.id}`" class="font-medium text-primary hover:underline">{{ parent.firstName }} {{ parent.lastName }}</NuxtLink>
            </div>
            <div v-if="!c.parentId" class="mt-3">
              <div class="mb-1.5 flex items-center justify-between">
                <p class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ t("sc.profile.children") }}</p>
                <Button v-if="money" size="xs" variant="ghost" @click="childOpen = true"><UserPlus />{{ t("sc.profile.addChild") }}</Button>
              </div>
              <ul v-if="kids.length" class="space-y-1">
                <li v-for="k in kids" :key="k.id">
                  <NuxtLink :to="`/staff/clients/${k.id}`" class="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent">
                    <Baby class="size-3.5 text-muted-foreground" />
                    <span class="font-medium">{{ k.firstName }} {{ k.lastName }}</span>
                    <span class="text-xs text-muted-foreground">{{ ageOn(k.birthDate, d) }} {{ t("sc.profile.years") }}</span>
                  </NuxtLink>
                </li>
              </ul>
              <p v-else class="text-xs text-muted-foreground">{{ t("common.none") }}</p>
            </div>
          </CardContent>
        </Card>

        <!-- waiver -->
        <Card class="gap-0 py-0">
          <CardHeader class="border-b px-4 py-3"><CardTitle class="text-base">{{ t("sc.waiver.title", { season: dbs.db.settings.season }) }}</CardTitle></CardHeader>
          <CardContent class="px-4 py-3 text-sm">
            <div v-if="waiver" class="flex items-start gap-2">
              <FileCheck2 class="mt-0.5 size-4 text-success" />
              <p>
                {{ t("sc.waiver.signed", { at: stampShort(waiver.signedAt), kind: t(`sc.waiver.kind.${waiver.kind}`), lang: waiver.lang.toUpperCase() }) }}
                <template v-if="waiver.kind === 'child' && parent"><br /><span class="text-muted-foreground">{{ t("sc.waiver.byParent", { name: `${parent.firstName} ${parent.lastName}` }) }}</span></template>
              </p>
            </div>
            <div v-else class="space-y-2">
              <p class="flex items-center gap-2 text-warning-foreground"><FileWarning class="size-4 text-warning" />{{ c.parentId ? t("sc.waiver.missingChild") : t("sc.waiver.missingAdult") }}</p>
              <div class="flex gap-2">
                <Select v-model="waiverLang">
                  <SelectTrigger class="w-24"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="bg">BG</SelectItem>
                    <SelectItem value="en">EN</SelectItem>
                  </SelectContent>
                </Select>
                <Button @click="sign">{{ t("sc.waiver.signNow") }}</Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <!-- levels -->
        <Card class="gap-0 py-0">
          <CardHeader class="flex flex-row items-center justify-between border-b px-4 py-3">
            <CardTitle class="text-base">{{ t("sc.level.title") }}</CardTitle>
            <InfoHint :text="t('sc.level.hint')" />
          </CardHeader>
          <CardContent class="space-y-1.5 px-4 py-3">
            <div v-for="s in lessonSports" :key="s.id" class="flex items-center gap-2">
              <span class="flex size-6 shrink-0 items-center justify-center rounded text-white" :style="{ background: SPORT_COLOR[s.id] }"><AppIcon :name="s.icon" class="size-3.5" /></span>
              <span class="min-w-0 flex-1 truncate text-sm">{{ L(s.name) }}</span>
              <Select :model-value="c.levels[s.id]" @update:model-value="(v) => v && changeLevel(s.id, v as Level)">
                <SelectTrigger :class="cn('h-8 w-36 text-xs', LV_TONE[c.levels[s.id] ?? ''])"><SelectValue :placeholder="t('sc.level.none')" /></SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="l in ['beginner', 'intermediate', 'advanced']" :key="l" :value="l">{{ t(`level.${l}`) }}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        <!-- standing discount -->
        <Card v-if="money" class="gap-0 py-0">
          <CardHeader class="flex flex-row items-center justify-between border-b px-4 py-3">
            <CardTitle class="flex items-center gap-2 text-base">{{ t("sc.discount.title") }}<InfoHint :text="t('sc.discount.hint')" /></CardTitle>
            <Button size="xs" variant="outline" @click="discOpen = true"><Percent />{{ c.discount ? t("common.edit") : t("common.add") }}</Button>
          </CardHeader>
          <CardContent class="px-4 py-3 text-sm">
            <p v-if="c.discount">
              <b>{{ c.discount.kind === "percent" ? `${c.discount.value}%` : eur(c.discount.value) }}</b>
              <span class="text-muted-foreground"> · {{ c.discount.note || t("sc.discount.noNote") }}</span>
            </p>
            <p v-else class="text-muted-foreground">{{ t("common.none") }}</p>
          </CardContent>
        </Card>

        <!-- packages -->
        <Card class="gap-0 py-0">
          <CardHeader class="border-b px-4 py-3"><CardTitle class="flex items-center gap-2 text-base"><PackageIcon class="size-4 text-muted-foreground" />{{ t("sc.pkg.title") }}</CardTitle></CardHeader>
          <CardContent class="p-0">
            <ul v-if="packages.length" class="divide-y text-sm">
              <li v-for="p in packages" :key="p.id" class="px-4 py-2">
                <div class="flex items-center gap-2">
                  <span class="font-medium">{{ sportName(p.sportId) }}</span>
                  <span class="text-xs text-muted-foreground">{{ t(`type.${p.type}`) }} · {{ t(`level.${p.level}`) }}</span>
                  <StatusPill class="ml-auto" :status="pkgState(p)" :tone="pkgState(p) === 'active' ? 'teal' : 'slate'" :label="t(`sc.pkg.state.${pkgState(p)}`)" />
                </div>
                <div class="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div class="h-full bg-primary" :style="{ width: `${(p.usedHours / p.hours) * 100}%` }" /></div>
                  <span class="tabular-nums">{{ p.usedHours }}/{{ p.hours }} {{ t("common.hours") }}</span>
                  <span>· {{ t("sc.pkg.until", { date: dateShort(p.validUntil) }) }}</span>
                  <span v-if="money">· {{ eur(p.price) }}</span>
                </div>
              </li>
            </ul>
            <p v-else class="px-4 py-3 text-sm text-muted-foreground">{{ t("common.none") }}</p>
          </CardContent>
        </Card>

        <!-- credits -->
        <Card v-if="money" class="gap-0 py-0">
          <CardHeader class="border-b px-4 py-3"><CardTitle class="flex items-center gap-2 text-base"><Ticket class="size-4 text-muted-foreground" />{{ t("sc.credit.title") }}</CardTitle></CardHeader>
          <CardContent class="p-0">
            <ul v-if="credits.length" class="divide-y text-sm">
              <li v-for="cr in credits" :key="cr.id" class="flex items-center gap-2 px-4 py-2">
                <span class="min-w-0 flex-1">
                  <span class="block truncate">{{ cr.reason }}</span>
                  <span class="block text-xs text-muted-foreground">{{ t("sc.credit.until", { date: dateShort(cr.expiresOn) }) }}</span>
                </span>
                <span :class="cn('shrink-0 text-right tabular-nums', cr.expiresOn < d && 'line-through text-muted-foreground')">
                  <b>{{ eur(cr.amount - cr.used) }}</b>
                  <span class="block text-[11px] text-muted-foreground">{{ t("sc.credit.of", { amount: eur(cr.amount) }) }}</span>
                </span>
              </li>
            </ul>
            <p v-else class="px-4 py-3 text-sm text-muted-foreground">{{ t("common.none") }}</p>
          </CardContent>
        </Card>
      </div>

      <!-- right column -->
      <div class="space-y-5 lg:col-span-2">
        <!-- notes -->
        <Card class="gap-0 py-0">
          <CardHeader class="flex flex-row flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <CardTitle class="flex items-center gap-2 text-base"><NotebookPen class="size-4 text-muted-foreground" />{{ t("sc.notes.title") }}</CardTitle>
            <span class="inline-flex items-center gap-1 rounded-md bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground"><EyeOff class="size-3.5" />{{ t("sc.notes.hidden") }}</span>
          </CardHeader>
          <CardContent class="px-4 py-3">
            <form class="flex flex-col gap-2 sm:flex-row sm:items-end" @submit.prevent="saveNote">
              <Textarea v-model="note" rows="2" class="flex-1" :placeholder="t('sc.notes.placeholder')" />
              <Button type="submit" :disabled="!note.trim()">{{ t("common.add") }}</Button>
            </form>
            <ol v-if="c.notes.length" class="mt-3 space-y-2 border-l-2 border-muted pl-3">
              <li v-for="n in c.notes" :key="n.id" class="relative text-sm">
                <span class="absolute -left-[17px] top-1.5 size-2 rounded-full bg-primary" />
                <p class="whitespace-pre-line">{{ n.text }}</p>
                <p class="text-xs text-muted-foreground">{{ n.author }} · {{ stampShort(n.at) }}</p>
              </li>
            </ol>
            <p v-else class="mt-3 text-sm text-muted-foreground">{{ t("sc.notes.empty") }}</p>
          </CardContent>
        </Card>

        <ClientTabCard v-if="money" :client-id="c.id" />
        <ClientStaysCard :client-id="c.id" />
        <ClientFollowUps v-if="money" :client-id="c.id" />

        <!-- history -->
        <Card class="gap-0 py-0">
          <CardHeader class="border-b px-4 py-3"><CardTitle class="text-base">{{ t("sc.history.title", { n: history.length }) }}</CardTitle></CardHeader>
          <CardContent class="p-0">
            <p v-if="!history.length" class="px-4 py-6 text-center text-sm text-muted-foreground">{{ t("sc.history.empty") }}</p>
            <Table v-else>
              <TableHeader>
                <TableRow>
                  <TableHead>{{ t("common.date") }}</TableHead>
                  <TableHead>{{ t("common.sport") }}</TableHead>
                  <TableHead class="hidden sm:table-cell">{{ t("sc.book.type") }}</TableHead>
                  <TableHead class="hidden md:table-cell">{{ t("common.instructor") }}</TableHead>
                  <TableHead>{{ t("common.status") }}</TableHead>
                  <TableHead class="hidden sm:table-cell">{{ t("sc.col.paidBy") }}</TableHead>
                  <TableHead v-if="money" class="text-right">{{ t("common.price") }}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="b in history.slice(0, historyLimit)" :key="b.id" class="cursor-pointer" @click="openBooking(b)">
                  <TableCell class="whitespace-nowrap tabular-nums">
                    {{ dateShort(b.date) }} <span class="text-muted-foreground">{{ b.start }}</span>
                    <span class="block text-[11px] text-muted-foreground">{{ b.code }}</span>
                  </TableCell>
                  <TableCell class="whitespace-nowrap">
                    <span class="inline-flex items-center gap-1.5"><span class="size-2 rounded-full" :style="{ background: SPORT_COLOR[b.sportId] }" />{{ sportName(b.sportId) }}</span>
                    <span class="block text-[11px] text-muted-foreground">{{ t(`level.${b.level}`) }}<template v-if="b.clientId !== c.id"> · {{ t("sc.history.participant") }}</template></span>
                  </TableCell>
                  <TableCell class="hidden sm:table-cell">{{ b.kind === "rental" ? t("sc.kind.rental") : sessionOf(b) ? t(`type.${sessionOf(b)!.type}`) : "—" }}</TableCell>
                  <TableCell class="hidden md:table-cell">{{ instructorOfBooking(dbs.db, b)?.name ?? "—" }}</TableCell>
                  <TableCell><StatusPill :status="b.status" /></TableCell>
                  <TableCell class="hidden sm:table-cell">
                    <StatusPill v-if="b.kind === 'rental' ? money : seesPaidOf(me.role, me.instructorId, sessionOf(b))" :status="b.paidBy" />
                    <span v-else class="text-muted-foreground">—</span>
                  </TableCell>
                  <TableCell v-if="money" class="text-right tabular-nums">{{ eur(b.price) }}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
            <div v-if="history.length > historyLimit" class="border-t p-1.5 text-center">
              <Button size="xs" variant="ghost" @click="historyLimit += 50">{{ t("sc.showMore", { n: history.length - historyLimit }) }}</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>

    <StaffClientFormDialog v-model:open="editOpen" :client="c" />
    <StaffClientFormDialog v-model:open="childOpen" :parent-id="c.id" />
    <ClientGdprDialog v-model:open="gdprOpen" :client-id="c.id" />
    <BookingDetailSheet v-model:open="sheetOpen" :booking-id="bookingId" />
    <StaffNewBookingDialog v-if="money" v-model:open="newOpen" :prefill="{ clientId: c.id }" />

    <Dialog v-model:open="discOpen">
      <DialogScrollContent class="max-w-sm">
        <DialogHeader>
          <DialogTitle>{{ t("sc.discount.title") }}</DialogTitle>
          <DialogDescription>{{ t("sc.discount.hint") }}</DialogDescription>
        </DialogHeader>
        <form class="grid gap-3" @submit.prevent="saveDiscount">
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="k in ['percent', 'amount'] as const"
              :key="k"
              type="button"
              :class="cn('rounded-md border px-2 py-1.5 text-sm', disc.kind === k ? 'border-primary bg-primary/8 font-semibold text-primary' : 'hover:bg-accent')"
              @click="disc.kind = k"
            >
              {{ t(`sc.discount.${k}`) }}
            </button>
          </div>
          <div class="space-y-1.5">
            <Label for="sd-val">{{ disc.kind === "percent" ? "%" : "€" }}</Label>
            <Input id="sd-val" v-model="disc.value" inputmode="decimal" />
          </div>
          <div class="space-y-1.5">
            <Label for="sd-note">{{ t("sc.discount.note") }} <span class="text-muted-foreground">({{ t("common.optional") }})</span></Label>
            <Input id="sd-note" v-model="disc.note" />
          </div>
          <DialogFooter class="gap-2">
            <Button v-if="c.discount" type="button" variant="ghost" class="text-destructive sm:mr-auto" @click="removeDiscount">{{ t("sc.discount.remove") }}</Button>
            <Button type="button" variant="outline" @click="discOpen = false">{{ t("common.cancel") }}</Button>
            <Button type="submit" :disabled="!discValid">{{ t("common.save") }}</Button>
          </DialogFooter>
        </form>
      </DialogScrollContent>
    </Dialog>
  </div>
</template>
