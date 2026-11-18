<!-- app/components/register/RegisterForm.vue -->
<!-- The public registration form: personal data, stay, sports & level, children, notes, the season
     waiver and a drawn signature → submitRegistration (no login needed). Phone-first, one column. -->
<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue"
import { toast } from "vue-sonner"
import { Baby, CalendarDays, FileSignature, Plus, Send, Trash2, User, Waves } from "lucide-vue-next"
import type { BaseId, Lang, Level, Registration, SportId } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Checkbox } from "@/components/ui/checkbox"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "@/composables/useI18n"
import { CHILD_AGE } from "@/lib/domain/clients"
import { today } from "@/lib/domain/core"
import { MAX_CHILDREN, submitRegistration, type RegistrationChild } from "@/lib/domain/registrations"
import { MAX_LESSONS_WANTED } from "@/lib/domain/stays"
import { ageOn } from "@/lib/time"
import { cn } from "@/lib/utils"
import SignaturePad from "./SignaturePad.vue"

const emit = defineEmits<{ submitted: [Registration] }>()

const dbs = useDb()
const session = useSession()
const { t, L } = useI18n()

const f = reactive({
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  birthDate: "",
  lang: session.lang as Lang,
  baseId: null as BaseId | null,
  stayFrom: "",
  stayTo: "",
  sports: [] as SportId[],
  level: "beginner" as Level,
  lessonsWanted: 3,
  notes: "",
  children: [] as RegistrationChild[],
  waiverAccepted: false,
  signature: "",
})
const touched = ref(false)
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const LEVELS: Level[] = ["beginner", "intermediate", "advanced"]
const s = computed(() => dbs.db.settings)
const now = computed(() => today(dbs.db))
const minStay = computed(() => (now.value > s.value.seasonStart ? now.value : s.value.seasonStart))

// The form follows the language the visitor picks for the school's e-mails.
watch(() => f.lang, (l) => (session.lang = l))

const sports = computed(() => dbs.db.sports.filter((x) => x.lesson && (!f.baseId || x.bases.includes(f.baseId))))
watch(sports, (list) => (f.sports = f.sports.filter((id) => list.some((x) => x.id === id))))

function toggleSport(id: SportId): void {
  f.sports = f.sports.includes(id) ? f.sports.filter((x) => x !== id) : [...f.sports, id]
}
function addChild(): void {
  if (f.children.length < MAX_CHILDREN) f.children.push({ firstName: "", lastName: f.lastName, birthDate: "" })
}

function childError(c: RegistrationChild): Record<string, string> {
  const e: Record<string, string> = {}
  if (!c.firstName.trim()) e.firstName = t("client.firstNameRequired")
  if (!c.lastName.trim()) e.lastName = t("client.lastNameRequired")
  if (!DATE.test(c.birthDate)) e.birthDate = t("client.birthDateRequired")
  else if (c.birthDate > now.value) e.birthDate = t("client.birthDateFuture")
  else if (ageOn(c.birthDate, now.value) >= CHILD_AGE) e.birthDate = t("reg.childOver18")
  return e
}

const errors = computed(() => {
  const e: Record<string, string> = {}
  if (!f.firstName.trim()) e.firstName = t("client.firstNameRequired")
  if (!f.lastName.trim()) e.lastName = t("client.lastNameRequired")
  if (!EMAIL.test(f.email.trim())) e.email = t("client.emailInvalid")
  if (f.phone.replace(/\D/g, "").length < 8) e.phone = t("client.phoneInvalid")
  if (!DATE.test(f.birthDate)) e.birthDate = t("client.birthDateRequired")
  else if (f.birthDate > now.value) e.birthDate = t("client.birthDateFuture")
  else if (ageOn(f.birthDate, now.value) < CHILD_AGE) e.birthDate = t("reg.adultOnly")
  if (!!f.stayFrom !== !!f.stayTo) e.stay = t("reg.err.stayBoth")
  else if (f.stayFrom && f.stayFrom > f.stayTo) e.stay = t("stays.err.order")
  else if (f.stayFrom && (f.stayFrom < s.value.seasonStart || f.stayTo > s.value.seasonEnd)) e.stay = t("stays.err.season", { from: s.value.seasonStart, to: s.value.seasonEnd })
  if (f.sports.length === 0) e.sports = t("reg.err.sports")
  if (f.children.some((c) => Object.keys(childError(c)).length > 0)) e.children = t("reg.err.childrenFix")
  if (!f.waiverAccepted) e.waiver = t("reg.err.waiver")
  if (!f.signature) e.signature = t("reg.err.signature")
  return e
})
const valid = computed(() => Object.keys(errors.value).length === 0)

const fullName = computed(() => `${f.firstName} ${f.lastName}`.trim() || "…")
const waiverAdult = computed(() => [1, 2, 3, 4, 5, 6].map((i) => t(`wv.adult.p${i}`, { name: fullName.value, season: s.value.season })))
const waiverChild = computed(() => {
  const names = f.children.map((c) => `${c.firstName} ${c.lastName}`.trim()).filter(Boolean).join(", ") || "…"
  return [1, 2, 3, 4, 5, 6].map((i) => t(`wv.child.p${i}`, { name: names, parent: fullName.value, season: s.value.season }))
})

const busy = ref(false)
function submit(): void {
  touched.value = true
  if (!valid.value) {
    toast.error(t("reg.fixErrors"))
    return
  }
  busy.value = true
  // Visitors are not logged in, so there is no actor: submitRegistration is actor-free by design.
  const res = submitRegistration(dbs.db, {
    ...f,
    stayFrom: f.stayFrom || null,
    stayTo: f.stayTo || null,
    children: f.children.map((c) => ({ ...c })),
    sports: [...f.sports],
  })
  busy.value = false
  if (!res.ok) {
    toast.error(t(res.error, res.params))
    return
  }
  emit("submitted", res.value)
}

const err = (k: string): string | undefined => (touched.value ? errors.value[k] : undefined)
const chip = (on: boolean): string =>
  cn("inline-flex h-10 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition", on ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-accent")
</script>

<template>
  <form class="space-y-5" novalidate @submit.prevent="submit">
    <!-- About you -->
    <section class="rounded-2xl border bg-card p-4 sm:p-6">
      <h2 class="mb-4 flex items-center gap-2 font-semibold"><User class="size-4 text-primary" />{{ t("reg.secYou") }}</h2>
      <div class="grid gap-3 sm:grid-cols-2">
        <div class="space-y-1.5">
          <Label for="rg-first">{{ t("signup.firstName") }} *</Label>
          <Input id="rg-first" v-model="f.firstName" autocomplete="given-name" class="h-11" />
          <p v-if="err('firstName')" class="text-xs text-destructive">{{ err("firstName") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="rg-last">{{ t("signup.lastName") }} *</Label>
          <Input id="rg-last" v-model="f.lastName" autocomplete="family-name" class="h-11" />
          <p v-if="err('lastName')" class="text-xs text-destructive">{{ err("lastName") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="rg-phone">{{ t("common.phone") }} *</Label>
          <Input id="rg-phone" v-model="f.phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="+359 …" class="h-11" />
          <p v-if="err('phone')" class="text-xs text-destructive">{{ err("phone") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="rg-email">{{ t("common.email") }} *</Label>
          <Input id="rg-email" v-model="f.email" type="email" inputmode="email" autocomplete="email" class="h-11" />
          <p v-if="err('email')" class="text-xs text-destructive">{{ err("email") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label for="rg-birth">{{ t("signup.birthDate") }} *</Label>
          <Input id="rg-birth" v-model="f.birthDate" type="date" autocomplete="bday" :max="now" class="h-11" />
          <p v-if="err('birthDate')" class="text-xs text-destructive">{{ err("birthDate") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label>{{ t("reg.lang") }}</Label>
          <div class="grid grid-cols-2 gap-1 rounded-xl border bg-muted/40 p-1" role="radiogroup">
            <button
              v-for="l in (['bg', 'en'] as const)"
              :key="l"
              type="button"
              role="radio"
              :aria-checked="f.lang === l"
              :class="cn('h-9 rounded-lg text-sm font-semibold transition', f.lang === l ? 'bg-card shadow' : 'text-muted-foreground')"
              @click="f.lang = l"
            >
              {{ l === "bg" ? "Български" : "English" }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Stay -->
    <section class="rounded-2xl border bg-card p-4 sm:p-6">
      <h2 class="mb-1 flex items-center gap-2 font-semibold"><CalendarDays class="size-4 text-primary" />{{ t("reg.secStay") }}</h2>
      <p class="mb-4 text-xs text-muted-foreground">{{ t("reg.secStayHint") }}</p>
      <div class="space-y-4">
        <div class="space-y-1.5">
          <Label>{{ t("common.base") }}</Label>
          <div class="flex flex-wrap gap-2">
            <button type="button" :class="chip(f.baseId === null)" @click="f.baseId = null">{{ t("reg.baseAny") }}</button>
            <button v-for="b in dbs.db.bases" :key="b.id" type="button" :class="chip(f.baseId === b.id)" @click="f.baseId = b.id">{{ L(b.name) }}</button>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div class="space-y-1.5">
            <Label for="rg-from">{{ t("reg.arrive") }}</Label>
            <Input id="rg-from" v-model="f.stayFrom" type="date" :min="minStay" :max="s.seasonEnd" class="h-11" />
          </div>
          <div class="space-y-1.5">
            <Label for="rg-to">{{ t("reg.depart") }}</Label>
            <Input id="rg-to" v-model="f.stayTo" type="date" :min="f.stayFrom || minStay" :max="s.seasonEnd" class="h-11" />
          </div>
        </div>
        <p v-if="err('stay')" class="text-xs text-destructive">{{ err("stay") }}</p>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium">{{ t("reg.lessonsWanted") }}</p>
            <p class="text-xs text-muted-foreground">{{ t("reg.lessonsWantedHint") }}</p>
          </div>
          <SiteCounter v-model="f.lessonsWanted" :min="0" :max="MAX_LESSONS_WANTED" :label="t('reg.lessonsWanted')" />
        </div>
      </div>
    </section>

    <!-- Sports & level -->
    <section class="rounded-2xl border bg-card p-4 sm:p-6">
      <h2 class="mb-4 flex items-center gap-2 font-semibold"><Waves class="size-4 text-primary" />{{ t("reg.secSports") }}</h2>
      <div class="space-y-4">
        <div class="space-y-1.5">
          <Label>{{ t("reg.sports") }} *</Label>
          <div class="flex flex-wrap gap-2">
            <button v-for="sp in sports" :key="sp.id" type="button" :aria-pressed="f.sports.includes(sp.id)" :class="chip(f.sports.includes(sp.id))" @click="toggleSport(sp.id)">
              <AppIcon :name="sp.icon" class="size-4" />{{ L(sp.name) }}
            </button>
          </div>
          <p v-if="err('sports')" class="text-xs text-destructive">{{ err("sports") }}</p>
        </div>
        <div class="space-y-1.5">
          <Label>{{ t("reg.level") }}</Label>
          <div class="grid grid-cols-3 gap-1 rounded-xl border bg-muted/40 p-1" role="radiogroup">
            <button
              v-for="lv in LEVELS"
              :key="lv"
              type="button"
              role="radio"
              :aria-checked="f.level === lv"
              :class="cn('h-10 rounded-lg px-1 text-xs font-semibold transition sm:text-sm', f.level === lv ? 'bg-card shadow' : 'text-muted-foreground')"
              @click="f.level = lv"
            >
              {{ t(`level.${lv}`) }}
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Children -->
    <section class="rounded-2xl border bg-card p-4 sm:p-6">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h2 class="flex items-center gap-2 font-semibold"><Baby class="size-4 text-primary" />{{ t("reg.secChildren") }}</h2>
        <Button type="button" variant="outline" size="sm" :disabled="f.children.length >= MAX_CHILDREN" @click="addChild"><Plus class="size-4" />{{ t("reg.addChild") }}</Button>
      </div>
      <p v-if="f.children.length === 0" class="text-sm text-muted-foreground">{{ t("reg.noChildren") }}</p>
      <div v-for="(c, i) in f.children" :key="i" class="mt-3 rounded-xl border bg-muted/30 p-3">
        <div class="mb-2 flex items-center justify-between">
          <p class="text-sm font-semibold">{{ t("reg.childN", { n: i + 1 }) }}</p>
          <button type="button" class="rounded p-1.5 text-muted-foreground hover:text-destructive" :aria-label="t('common.delete')" @click="f.children.splice(i, 1)"><Trash2 class="size-4" /></button>
        </div>
        <div class="grid gap-2 sm:grid-cols-3">
          <div class="space-y-1">
            <Input v-model="c.firstName" :placeholder="t('signup.firstName')" :aria-label="t('signup.firstName')" class="h-11" />
            <p v-if="touched && childError(c).firstName" class="text-xs text-destructive">{{ childError(c).firstName }}</p>
          </div>
          <div class="space-y-1">
            <Input v-model="c.lastName" :placeholder="t('signup.lastName')" :aria-label="t('signup.lastName')" class="h-11" />
            <p v-if="touched && childError(c).lastName" class="text-xs text-destructive">{{ childError(c).lastName }}</p>
          </div>
          <div class="space-y-1">
            <Input v-model="c.birthDate" type="date" :max="now" :aria-label="t('signup.birthDate')" class="h-11" />
            <p v-if="touched && childError(c).birthDate" class="text-xs text-destructive">{{ childError(c).birthDate }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- Notes -->
    <section class="rounded-2xl border bg-card p-4 sm:p-6">
      <Label for="rg-notes" class="mb-1.5 block font-semibold">{{ t("common.notes") }} <span class="font-normal text-muted-foreground">({{ t("common.optional") }})</span></Label>
      <Textarea id="rg-notes" v-model="f.notes" rows="3" maxlength="1000" :placeholder="t('reg.notesPh')" />
    </section>

    <!-- Waiver + signature -->
    <section class="rounded-2xl border bg-card">
      <div class="flex items-center gap-3 border-b px-4 py-3 sm:px-6">
        <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-indigo/10 text-brand-indigo"><FileSignature class="size-4.5" /></span>
        <div class="min-w-0">
          <p class="text-sm font-semibold">{{ t("wv.adultTitle") }} {{ s.season }}</p>
          <p class="text-xs text-muted-foreground">{{ t("reg.waiverHint") }}</p>
        </div>
      </div>
      <div class="max-h-60 space-y-2 overflow-y-auto px-4 py-3 text-[13px] leading-relaxed text-muted-foreground sm:px-6">
        <p v-for="(p, i) in waiverAdult" :key="`a${i}`">{{ p }}</p>
        <template v-if="f.children.length">
          <p class="pt-2 font-semibold text-foreground">{{ t("wv.childTitle") }}</p>
          <p v-for="(p, i) in waiverChild" :key="`c${i}`">{{ p }}</p>
        </template>
      </div>
      <div class="space-y-4 border-t px-4 py-4 sm:px-6">
        <label class="flex cursor-pointer items-start gap-3 text-sm">
          <Checkbox v-model="f.waiverAccepted" class="mt-0.5" />
          <span>{{ f.children.length ? t("reg.agreeWithChildren") : t("wv.agree") }}</span>
        </label>
        <p v-if="err('waiver')" class="-mt-2 text-xs text-destructive">{{ err("waiver") }}</p>
        <div>
          <p class="mb-1.5 text-sm font-medium">{{ t("reg.signature") }} *</p>
          <SignaturePad v-model="f.signature" :invalid="!!err('signature')" />
          <p v-if="err('signature')" class="text-xs text-destructive">{{ err("signature") }}</p>
        </div>
      </div>
    </section>

    <p v-if="touched && err('children')" class="text-sm text-destructive">{{ err("children") }}</p>
    <Button type="submit" class="h-12 w-full text-base font-semibold" :disabled="busy || (touched && !valid)">
      <Send class="size-4" />{{ t("reg.submit") }}
    </Button>
    <p class="text-center text-xs text-muted-foreground">{{ t("reg.privacy") }}</p>
  </form>
</template>
