// app/lib/domain/registrations.ts
// The school's public, shareable registration form (/register) and the staff review queue
// (/staff/registrations). A visitor submits without logging in; reception or the manager then
// approves it into a new client profile, links it to an existing one, or rejects it. A reviewed
// registration can never be reviewed again.
import type { BaseId, Client, Db, Lang, Level, Registration, Result, SportId, Stay } from "@/types/domain"
import { uid } from "@/lib/ids"
import { addDays } from "@/lib/time"
import { childrenOf, createClient, hasWaiver, signWaiver, validateClient } from "./clients"
import { clientOf, fail, ok, stamp, type Actor } from "./core"
import { notify } from "./notify"
import { checkStay, createStay, MAX_LESSONS_WANTED, updateStay } from "./stays"

export const SIGNATURE_MAX_CHARS = 150_000
export const MAX_CHILDREN = 6
const LEVELS: Level[] = ["beginner", "intermediate", "advanced"]

export interface RegistrationChild {
  firstName: string
  lastName: string
  birthDate: string
}

export interface RegistrationInput {
  firstName: string
  lastName: string
  email: string
  phone: string
  birthDate: string
  lang: Lang
  baseId: BaseId | null
  stayFrom: string | null
  stayTo: string | null
  sports: SportId[]
  level: Level
  lessonsWanted: number
  notes: string
  children: RegistrationChild[]
  signature: string
  waiverAccepted: boolean
}

const canReview = (a: Actor): boolean => a.role === "manager" || a.role === "reception"

export function validSignature(sig: string): boolean {
  return (/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sig) || sig.startsWith("data:image/svg+xml")) && sig.length > 30 && sig.length <= SIGNATURE_MAX_CHARS
}

// Everything the form checks, checked again here. Stay dates are optional, but both or neither.
export function validateRegistration(db: Db, r: RegistrationInput): Result<true> {
  const adult = validateClient(db, { firstName: r.firstName, lastName: r.lastName, email: r.email, phone: r.phone, birthDate: r.birthDate }, false)
  if (!adult.ok) return adult
  if (r.lang !== "bg" && r.lang !== "en") return fail("reg.err.lang")
  if (r.baseId !== null && !db.bases.some((b) => b.id === r.baseId)) return fail("reg.err.base")
  if (!!r.stayFrom !== !!r.stayTo) return fail("reg.err.stayBoth")
  if (r.sports.length === 0) return fail("reg.err.sports")
  if (r.sports.some((id) => !db.sports.some((s) => s.id === id && s.lesson))) return fail("reg.err.sports")
  if (!LEVELS.includes(r.level)) return fail("reg.err.level")
  if (!Number.isInteger(r.lessonsWanted) || r.lessonsWanted < 0 || r.lessonsWanted > MAX_LESSONS_WANTED) return fail("stays.err.lessons", { max: MAX_LESSONS_WANTED })
  if (r.notes.length > 1000) return fail("reg.err.notes")
  if (r.children.length > MAX_CHILDREN) return fail("reg.err.children", { max: MAX_CHILDREN })
  for (const ch of r.children) {
    const v = validateClient(db, { firstName: ch.firstName, lastName: ch.lastName, email: "", phone: "", birthDate: ch.birthDate }, true)
    if (!v.ok) return fail("reg.err.childInvalid", { name: `${ch.firstName} ${ch.lastName}`.trim() || "?" })
  }
  if (!r.waiverAccepted) return fail("reg.err.waiver")
  if (!validSignature(r.signature)) return fail("reg.err.signature")
  return ok(true)
}

// Stay dates are checked with the same rules as a staff-made stay. For a known client, a stay
// that overlaps exactly one existing stay is merged into it (union of the dates, the larger
// "lessons wanted"); overlapping two or more stays is refused.
type StayPlan = { kind: "none" } | { kind: "create" } | { kind: "extend"; stay: Stay; from: string; to: string; lessonsWanted: number }

function planStay(db: Db, r: Pick<Registration, "stayFrom" | "stayTo" | "baseId" | "lessonsWanted">, clientId: string | null): Result<StayPlan> {
  if (!r.stayFrom || !r.stayTo) return ok({ kind: "none" })
  const base = checkStay(db, { baseId: r.baseId, from: r.stayFrom, to: r.stayTo, lessonsWanted: r.lessonsWanted }, null)
  if (!base.ok) return base
  if (!clientId) return ok({ kind: "create" })
  const over = db.stays.filter((s) => s.clientId === clientId && s.from <= r.stayTo! && r.stayFrom! <= s.to)
  if (over.length === 0) return ok({ kind: "create" })
  if (over.length > 1) return fail("stays.err.overlap", { from: over[0]!.from, to: over[0]!.to })
  const stay = over[0]!
  const from = stay.from < r.stayFrom ? stay.from : r.stayFrom
  const to = stay.to > r.stayTo ? stay.to : r.stayTo
  const merged = checkStay(db, { baseId: stay.baseId, from, to, lessonsWanted: Math.max(stay.lessonsWanted, r.lessonsWanted) }, clientId, stay.id)
  if (!merged.ok) return merged
  return ok({ kind: "extend", stay, from, to, lessonsWanted: Math.max(stay.lessonsWanted, r.lessonsWanted) })
}

// Public: no actor (visitors are not logged in). Reception of the chosen base (or Perla) is told.
export function submitRegistration(db: Db, input: RegistrationInput): Result<Registration> {
  const v = validateRegistration(db, input)
  if (!v.ok) return v
  const sv = planStay(db, input, null)
  if (!sv.ok) return sv
  const email = input.email.trim().toLowerCase()
  if (db.registrations.some((r) => r.status === "pending" && r.email.trim().toLowerCase() === email)) return fail("reg.err.duplicate")
  const reg: Registration = {
    id: uid("reg"),
    createdAt: stamp(db),
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
    birthDate: input.birthDate,
    lang: input.lang,
    baseId: input.baseId,
    stayFrom: input.stayFrom || null,
    stayTo: input.stayTo || null,
    sports: [...new Set(input.sports)],
    level: input.level,
    lessonsWanted: input.lessonsWanted,
    notes: input.notes.trim(),
    children: input.children.map((c) => ({ firstName: c.firstName.trim(), lastName: c.lastName.trim(), birthDate: c.birthDate })),
    signature: input.signature,
    waiverAccepted: true,
    status: "pending",
    clientId: null,
    reviewedBy: null,
    reviewedAt: null,
    reviewNote: "",
  }
  db.registrations.unshift(reg)
  notify(db, {
    channel: "app",
    audience: "reception",
    to: reg.baseId ?? "perla",
    subject: "reg.notif.new",
    body: `${reg.firstName} ${reg.lastName}${reg.children.length ? ` +${reg.children.length}` : ""}${reg.stayFrom ? ` · ${reg.stayFrom} → ${reg.stayTo}` : ""}`,
    refId: reg.id,
  })
  return ok(reg)
}

function pendingOf(db: Db, actor: Actor, id: string): Result<Registration> {
  if (!canReview(actor)) return fail("common.forbidden")
  const reg = db.registrations.find((r) => r.id === id)
  if (!reg) return fail("reg.err.notFound")
  if (reg.status !== "pending") return fail("reg.err.reviewed")
  return ok(reg)
}

// Existing adult profiles that look like the person who registered: same e-mail, same phone digits
// (last 8) or same full name. Best match first.
export function suggestMatches(db: Db, reg: Pick<Registration, "email" | "phone" | "firstName" | "lastName">): { client: Client; reasons: ("email" | "phone" | "name")[] }[] {
  const email = reg.email.trim().toLowerCase()
  const digits = reg.phone.replace(/\D/g, "").slice(-8)
  const name = `${reg.firstName} ${reg.lastName}`.trim().toLowerCase()
  const out: { client: Client; reasons: ("email" | "phone" | "name")[] }[] = []
  for (const c of db.clients) {
    if (c.deleted || c.parentId) continue
    const reasons: ("email" | "phone" | "name")[] = []
    if (email && c.email.toLowerCase() === email) reasons.push("email")
    if (digits.length >= 8 && c.phone.replace(/\D/g, "").endsWith(digits)) reasons.push("phone")
    if (name && `${c.firstName} ${c.lastName}`.toLowerCase() === name) reasons.push("name")
    if (reasons.length) out.push({ client: c, reasons })
  }
  return out.sort((a, b) => b.reasons.length - a.reasons.length)
}

// Children, season waivers, stay and levels → onto the client (new or existing).
function attach(db: Db, actor: Actor, reg: Registration, client: Client, plan: StayPlan): void {
  for (const ch of reg.children) {
    const same = childrenOf(db, client.id).find((k) => k.firstName.toLowerCase() === ch.firstName.toLowerCase() && k.birthDate === ch.birthDate)
    const kid = same ?? (() => {
      const res = createClient(db, { firstName: ch.firstName, lastName: ch.lastName, email: "", phone: "", birthDate: ch.birthDate, lang: reg.lang, parentId: client.id })
      return res.ok ? res.value : undefined
    })()
    if (kid && !hasWaiver(db, kid.id)) signWaiver(db, actor, kid.id, reg.lang)
  }
  if (!hasWaiver(db, client.id)) signWaiver(db, actor, client.id, reg.lang)
  if (plan.kind === "create" && reg.stayFrom && reg.stayTo) {
    createStay(db, actor, { clientId: client.id, baseId: reg.baseId, from: reg.stayFrom, to: reg.stayTo, lessonsWanted: reg.lessonsWanted, note: reg.notes, accommodation: "" })
  } else if (plan.kind === "extend") {
    updateStay(db, actor, plan.stay.id, { from: plan.from, to: plan.to, lessonsWanted: plan.lessonsWanted })
  }
  for (const s of reg.sports) if (!client.levels[s]) client.levels[s] = reg.level
}

function closeReview(db: Db, actor: Actor, reg: Registration, status: Registration["status"], clientId: string | null, note: string): void {
  reg.status = status
  reg.clientId = clientId
  reg.reviewedBy = actor.id
  reg.reviewedAt = stamp(db)
  reg.reviewNote = note.trim()
}

// Approve → a new client profile (children as sub-profiles), the season waiver for everybody
// (signed on the form), the stay when dates were given, levels for the chosen sports, an e-mail.
export function approveRegistration(db: Db, actor: Actor, id: string): Result<{ registration: Registration; client: Client }> {
  const p = pendingOf(db, actor, id)
  if (!p.ok) return p
  const reg = p.value
  if (db.clients.some((c) => !c.deleted && !c.parentId && c.email.toLowerCase() === reg.email.toLowerCase())) return fail("reg.err.emailTaken")
  const v = validateRegistration(db, { ...reg, waiverAccepted: true })
  if (!v.ok) return v
  const sv = planStay(db, reg, null)
  if (!sv.ok) return sv
  const res = createClient(db, { firstName: reg.firstName, lastName: reg.lastName, email: reg.email, phone: reg.phone, birthDate: reg.birthDate, lang: reg.lang })
  if (!res.ok) return res
  attach(db, actor, reg, res.value, sv.value)
  closeReview(db, actor, reg, "approved", res.value.id, "")
  notify(db, { channel: "email", audience: "client", to: res.value.id, subject: "reg.email.approved", body: `${reg.firstName} ${reg.lastName}`, refId: reg.id })
  return ok({ registration: reg, client: res.value })
}

// Link → the registration belongs to a profile that already exists (an adult). Its children, waiver,
// stay and levels are added to that profile; nothing already there is overwritten.
export function linkRegistration(db: Db, actor: Actor, id: string, clientId: string): Result<{ registration: Registration; client: Client }> {
  const p = pendingOf(db, actor, id)
  if (!p.ok) return p
  const reg = p.value
  const client = clientOf(db, clientId)
  if (!client) return fail("client.notFound")
  if (client.parentId) return fail("reg.err.linkChild")
  const sv = planStay(db, reg, client.id)
  if (!sv.ok) return sv
  for (const ch of reg.children) {
    const v = validateClient(db, { ...ch, email: "", phone: "" }, true)
    if (!v.ok) return fail("reg.err.childInvalid", { name: `${ch.firstName} ${ch.lastName}` })
  }
  attach(db, actor, reg, client, sv.value)
  closeReview(db, actor, reg, "linked", client.id, "")
  notify(db, { channel: "email", audience: "client", to: client.id, subject: "reg.email.linked", body: `${client.firstName} ${client.lastName}`, refId: reg.id })
  return ok({ registration: reg, client })
}

export function rejectRegistration(db: Db, actor: Actor, id: string, note: string): Result<Registration> {
  const p = pendingOf(db, actor, id)
  if (!p.ok) return p
  if (!note.trim()) return fail("reg.err.noteRequired")
  closeReview(db, actor, p.value, "rejected", null, note)
  notify(db, { channel: "email", audience: "client", to: p.value.email, subject: "reg.email.rejected", body: note.trim(), refId: p.value.id })
  return ok(p.value)
}

// ---- Demo data ------------------------------------------------------------------------------

// A small hand-drawn-looking signature as an SVG data URL (no binary files in the repo).
export function demoSignature(variant: number): string {
  const paths = [
    "M20 95 C 40 30, 60 30, 70 90 S 100 120, 120 60 S 160 40, 175 95 L 190 70 C 210 40, 240 110, 260 70 S 300 60, 330 85 L 370 80",
    "M25 100 Q 45 20 70 100 T 120 90 C 140 60, 150 60, 165 100 C 180 130, 210 40, 230 85 S 290 110, 310 70 Q 340 50 375 95",
    "M30 80 C 50 20, 80 140, 100 70 S 140 30, 150 90 L 170 60 C 190 40, 200 120, 230 90 S 280 50, 300 95 C 320 120, 350 60, 372 75",
  ]
  const d = paths[variant % paths.length]!
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="150" viewBox="0 0 400 150"><path d="${d}" fill="none" stroke="#1e1b4b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

// ~4 pending registrations (one family with children, one in English, one with the e-mail of an
// existing client to demo "link"), 1 approved and 1 rejected. Pure: explicit dates, no demo clock.
export function seedRegistrations(db: Db): void {
  const D = "2026-07-15"
  const base = {
    lang: "bg" as Lang,
    baseId: "perla" as BaseId | null,
    stayFrom: null as string | null,
    stayTo: null as string | null,
    level: "beginner" as Level,
    lessonsWanted: 3,
    notes: "",
    children: [] as RegistrationChild[],
    waiverAccepted: true,
    status: "pending" as Registration["status"],
    clientId: null as string | null,
    reviewedBy: null as string | null,
    reviewedAt: null as string | null,
    reviewNote: "",
  }
  const john = db.clients.find((c) => c.id === "cli-john-miller")
  const approvedClient = db.clients.find((c) => !c.deleted && !c.parentId && c.id !== "cli-maria" && c.id !== "cli-john-miller")
  const recs: Registration[] = [
    {
      ...base,
      id: "reg-seed-1",
      createdAt: `${D}T08:12:00`,
      firstName: "Десислава",
      lastName: "Николова",
      email: "desi.nikolova@example.com",
      phone: "+359 887 411 902",
      birthDate: "1988-11-03",
      stayFrom: addDays(D, 1),
      stayTo: addDays(D, 7),
      sports: ["surf", "swimming"],
      lessonsWanted: 5,
      notes: "Двете деца плуват добре, за първи път на сърф.",
      children: [
        { firstName: "Калина", lastName: "Николова", birthDate: "2015-06-18" },
        { firstName: "Борис", lastName: "Николов", birthDate: "2018-02-09" },
      ],
      signature: demoSignature(0),
    },
    {
      ...base,
      id: "reg-seed-2",
      createdAt: `${D}T07:40:00`,
      firstName: "Emma",
      lastName: "Clarke",
      email: "emma.clarke@example.com",
      phone: "+44 7700 900461",
      birthDate: "1994-04-22",
      lang: "en",
      stayFrom: addDays(D, -1),
      stayTo: addDays(D, 9),
      sports: ["surf", "sup"],
      level: "intermediate",
      lessonsWanted: 6,
      notes: "Mornings only, I work remotely in the afternoon.",
      signature: demoSignature(1),
    },
    {
      ...base,
      id: "reg-seed-3",
      createdAt: `${addDays(D, -1)}T21:05:00`,
      firstName: john?.firstName ?? "John",
      lastName: john?.lastName ?? "Miller",
      email: john?.email ?? "john.miller@example.com",
      phone: john?.phone ?? "+49 151 5550123",
      birthDate: john?.birthDate ?? "1986-05-14",
      lang: "en",
      stayFrom: addDays(D, 2),
      stayTo: addDays(D, 8),
      sports: ["windsurf"],
      lessonsWanted: 4,
      notes: "Back again this year — would like to try windsurfing.",
      signature: demoSignature(2),
    },
    {
      ...base,
      id: "reg-seed-4",
      createdAt: `${addDays(D, -1)}T18:30:00`,
      firstName: "Стоян",
      lastName: "Василев",
      email: "stoyan.vasilev@example.com",
      phone: "+359 899 220 315",
      birthDate: "1979-09-30",
      baseId: "silistar",
      sports: ["sup", "kayak"].filter((s) => db.sports.some((x) => x.id === s && x.lesson)) as SportId[],
      level: "beginner",
      lessonsWanted: 2,
      signature: demoSignature(1),
    },
    {
      ...base,
      id: "reg-seed-5",
      createdAt: `${addDays(D, -3)}T10:15:00`,
      firstName: approvedClient?.firstName ?? "Георги",
      lastName: approvedClient?.lastName ?? "Иванов",
      email: approvedClient?.email ?? "georgi.ivanov@example.com",
      phone: approvedClient?.phone ?? "+359 888 000 001",
      birthDate: approvedClient?.birthDate ?? "1990-04-12",
      sports: ["surf"],
      signature: demoSignature(0),
      status: "approved",
      clientId: approvedClient?.id ?? null,
      reviewedBy: "st-rec-perla",
      reviewedAt: `${addDays(D, -3)}T11:02:00`,
    },
    {
      ...base,
      id: "reg-seed-6",
      createdAt: `${addDays(D, -2)}T16:44:00`,
      firstName: "Тест",
      lastName: "Тестов",
      email: "test@example.com",
      phone: "+359 888 111 222",
      birthDate: "2000-01-01",
      sports: ["surf"],
      signature: demoSignature(2),
      status: "rejected",
      reviewedBy: "st-manager",
      reviewedAt: `${addDays(D, -2)}T17:10:00`,
      reviewNote: "Тестов запис, не е реален клиент.",
    },
  ]
  for (const r of recs) {
    if (r.sports.length === 0) r.sports = ["sup"]
    if (!db.registrations.some((x) => x.id === r.id)) db.registrations.push(r)
  }
}
