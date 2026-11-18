// app/lib/domain/stays.ts
// When a client is in town (Stay: trip dates) and on which days he can take a lesson
// (LessonAvailability), tracked separately. Answers "who is in town today" and "who is available
// and still needs lessons" for reception.
//
// Availability rule: if a client has availability records for days inside a stay, only those days
// count as available. If he has NO availability records inside that stay at all, he is treated as
// available every day of the stay (part "all") — most guests never tell us more than their dates.
import type { BaseId, Client, Db, LessonAvailability, Level, Result, SportId, Stay } from "@/types/domain"
import { uid } from "@/lib/ids"
import { addDays, dateRange } from "@/lib/time"
import { clientOf, fail, inSeason, ok, type Actor } from "./core"

const DATE = /^\d{4}-\d{2}-\d{2}$/
export const MAX_LESSONS_WANTED = 50

export interface StayInput {
  clientId: string
  baseId: BaseId | null
  from: string
  to: string
  accommodation?: string
  lessonsWanted: number
  note?: string
}

// Reception and the manager manage stays; a client may manage his own (and his children's).
export function canEditStays(actor: Actor, db: Db, clientId: string): boolean {
  if (actor.role === "manager" || actor.role === "reception") return true
  if (actor.role === "client") {
    const c = clientOf(db, clientId)
    return !!c && (c.id === actor.id || c.parentId === actor.id)
  }
  return false
}

export function validateStay(db: Db, input: StayInput, ignoreId: string | null = null): Result<true> {
  if (!clientOf(db, input.clientId)) return fail("client.notFound")
  return checkStay(db, input, input.clientId, ignoreId)
}

// The date / base / lessons rules, plus "no overlapping stays" when the client is known.
export function checkStay(db: Db, input: Omit<StayInput, "clientId">, clientId: string | null, ignoreId: string | null = null): Result<true> {
  if (!DATE.test(input.from) || !DATE.test(input.to)) return fail("stays.err.datesRequired")
  if (input.from > input.to) return fail("stays.err.order")
  if (!inSeason(db, input.from) || !inSeason(db, input.to)) {
    return fail("stays.err.season", { from: db.settings.seasonStart, to: db.settings.seasonEnd })
  }
  if (input.baseId !== null && !db.bases.some((b) => b.id === input.baseId)) return fail("stays.err.base")
  if (!Number.isInteger(input.lessonsWanted) || input.lessonsWanted < 0 || input.lessonsWanted > MAX_LESSONS_WANTED) {
    return fail("stays.err.lessons", { max: MAX_LESSONS_WANTED })
  }
  if (clientId) {
    const clash = db.stays.find((s) => s.clientId === clientId && s.id !== ignoreId && s.from <= input.to && input.from <= s.to)
    if (clash) return fail("stays.err.overlap", { from: clash.from, to: clash.to })
  }
  return ok(true)
}

export function createStay(db: Db, actor: Actor, input: StayInput): Result<Stay> {
  if (!canEditStays(actor, db, input.clientId)) return fail("common.forbidden")
  const v = validateStay(db, input)
  if (!v.ok) return v
  const s: Stay = {
    id: uid("stay"),
    clientId: input.clientId,
    baseId: input.baseId,
    from: input.from,
    to: input.to,
    accommodation: input.accommodation?.trim() ?? "",
    lessonsWanted: input.lessonsWanted,
    note: input.note?.trim() ?? "",
  }
  db.stays.push(s)
  return ok(s)
}

export function updateStay(db: Db, actor: Actor, id: string, patch: Partial<Omit<StayInput, "clientId">>): Result<Stay> {
  const s = db.stays.find((x) => x.id === id)
  if (!s) return fail("stays.err.notFound")
  if (!canEditStays(actor, db, s.clientId)) return fail("common.forbidden")
  const merged: StayInput = { ...s, ...patch, clientId: s.clientId }
  const v = validateStay(db, merged, s.id)
  if (!v.ok) return v
  Object.assign(s, {
    baseId: merged.baseId,
    from: merged.from,
    to: merged.to,
    accommodation: merged.accommodation?.trim() ?? "",
    lessonsWanted: merged.lessonsWanted,
    note: merged.note?.trim() ?? "",
  })
  dropOrphanAvailability(db, s.clientId)
  return ok(s)
}

export function deleteStay(db: Db, actor: Actor, id: string): Result<Stay> {
  const i = db.stays.findIndex((x) => x.id === id)
  if (i < 0) return fail("stays.err.notFound")
  const s = db.stays[i]!
  if (!canEditStays(actor, db, s.clientId)) return fail("common.forbidden")
  db.stays.splice(i, 1)
  dropOrphanAvailability(db, s.clientId)
  return ok(s)
}

// Availability days that are no longer inside any stay of the client are removed.
function dropOrphanAvailability(db: Db, clientId: string): void {
  db.availability = db.availability.filter((a) => a.clientId !== clientId || !!stayOn(db, clientId, a.date))
}

export interface AvailabilityInput {
  clientId: string
  date: string
  part: LessonAvailability["part"]
  note?: string
}

// One record per client per day: setting it again replaces the part / note.
export function setAvailability(db: Db, actor: Actor, input: AvailabilityInput): Result<LessonAvailability> {
  if (!canEditStays(actor, db, input.clientId)) return fail("common.forbidden")
  if (!clientOf(db, input.clientId)) return fail("client.notFound")
  if (!DATE.test(input.date)) return fail("stays.err.dateRequired")
  if (!["morning", "afternoon", "all"].includes(input.part)) return fail("stays.err.part")
  if (!stayOn(db, input.clientId, input.date)) return fail("stays.err.outsideStay")
  const existing = db.availability.find((a) => a.clientId === input.clientId && a.date === input.date)
  if (existing) {
    existing.part = input.part
    existing.note = input.note?.trim() ?? ""
    return ok(existing)
  }
  const a: LessonAvailability = { id: uid("avl"), clientId: input.clientId, date: input.date, part: input.part, note: input.note?.trim() ?? "" }
  db.availability.push(a)
  return ok(a)
}

export function removeAvailability(db: Db, actor: Actor, id: string): Result<LessonAvailability> {
  const i = db.availability.findIndex((a) => a.id === id)
  if (i < 0) return fail("stays.err.notFound")
  const a = db.availability[i]!
  if (!canEditStays(actor, db, a.clientId)) return fail("common.forbidden")
  db.availability.splice(i, 1)
  return ok(a)
}

// ---- Queries --------------------------------------------------------------------------------

export function staysOf(db: Db, clientId: string): Stay[] {
  return db.stays.filter((s) => s.clientId === clientId).sort((a, b) => a.from.localeCompare(b.from))
}

export function stayOn(db: Db, clientId: string, date: string): Stay | undefined {
  return db.stays.find((s) => s.clientId === clientId && s.from <= date && date <= s.to)
}

function atBase(s: Stay, baseId: BaseId | null | undefined): boolean {
  return !baseId || s.baseId === null || s.baseId === baseId
}

export interface InTown {
  client: Client
  stay: Stay
}

// Clients whose stay covers the date (optionally at one base; a stay without a base counts for both).
export function inTown(db: Db, date: string, baseId?: BaseId | null): InTown[] {
  const out: InTown[] = []
  for (const s of db.stays) {
    if (s.from > date || date > s.to || !atBase(s, baseId)) continue
    const client = clientOf(db, s.clientId)
    if (client) out.push({ client, stay: s })
  }
  return out.sort((a, b) => `${a.client.firstName} ${a.client.lastName}`.localeCompare(`${b.client.firstName} ${b.client.lastName}`))
}

// Non-cancelled lesson bookings dated inside the stay where the client takes part.
export function lessonsBookedInStay(db: Db, stay: Stay): number {
  return db.bookings.filter(
    (b) =>
      b.kind === "lesson" &&
      b.status !== "cancelled" &&
      b.date >= stay.from &&
      b.date <= stay.to &&
      (b.participants.some((p) => p.clientId === stay.clientId) || (b.participants.length === 0 && b.clientId === stay.clientId)),
  ).length
}

// Is the client available for a lesson that day? null = no (or not in town).
export function availabilityOn(db: Db, clientId: string, date: string): { part: LessonAvailability["part"]; explicit: boolean; note: string } | null {
  const stay = stayOn(db, clientId, date)
  if (!stay) return null
  const inStay = db.availability.filter((a) => a.clientId === clientId && a.date >= stay.from && a.date <= stay.to)
  if (inStay.length === 0) return { part: "all", explicit: false, note: "" }
  const rec = inStay.find((a) => a.date === date)
  return rec ? { part: rec.part, explicit: true, note: rec.note } : null
}

export interface NeedsLessons extends InTown {
  part: LessonAvailability["part"]
  explicit: boolean // false = no availability records, assumed available all stay
  booked: number
  remaining: number
  levels: Partial<Record<SportId, Level>>
}

// Clients in town on the date at the base, available that day, who still want more lessons than
// they have booked during the stay (remaining > 0), most remaining first.
export function needsLessons(db: Db, date: string, baseId: BaseId | null): NeedsLessons[] {
  const out: NeedsLessons[] = []
  for (const x of inTown(db, date, baseId)) {
    const av = availabilityOn(db, x.client.id, date)
    if (!av) continue
    const booked = lessonsBookedInStay(db, x.stay)
    const remaining = x.stay.lessonsWanted - booked
    if (remaining <= 0) continue
    out.push({ ...x, part: av.part, explicit: av.explicit, booked, remaining, levels: x.client.levels })
  }
  return out.sort((a, b) => b.remaining - a.remaining)
}

export interface Movement extends InTown {
  date: string
  kind: "arrive" | "leave"
}

// Arrivals (stay.from) and departures (stay.to) in the `days` days after `date` (date excluded).
export function movements(db: Db, date: string, days: number, baseId?: BaseId | null): Movement[] {
  const last = addDays(date, days)
  const out: Movement[] = []
  for (const s of db.stays) {
    if (!atBase(s, baseId)) continue
    const client = clientOf(db, s.clientId)
    if (!client) continue
    if (s.from > date && s.from <= last) out.push({ client, stay: s, date: s.from, kind: "arrive" })
    if (s.to > date && s.to <= last) out.push({ client, stay: s, date: s.to, kind: "leave" })
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind))
}

// How many clients are in town on each of `days` days starting at `from`.
export function inTownCounts(db: Db, from: string, days: number, baseId?: BaseId | null): { date: string; count: number }[] {
  return dateRange(from, addDays(from, days - 1)).map((date) => ({ date, count: inTown(db, date, baseId).length }))
}

// ---- Demo data ------------------------------------------------------------------------------

// Stays for ~12 existing clients around the demo day (Wed 15.07.2026) with availability for some,
// so /staff/stays looks alive. Pure: uses explicit dates, not the demo clock.
export function seedStays(db: Db): void {
  const D = "2026-07-15"
  const preferred = ["cli-maria", "cli-john-miller", "cli-anna-schmidt", "cli-lucas-moreau", "cli-georgi-ivanov", "cli-elena-dimitrova", "cli-nikolay-petkov"]
  const adults = db.clients.filter((c) => !c.deleted && !c.parentId)
  const picked: Client[] = []
  for (const id of preferred) {
    const c = adults.find((x) => x.id === id)
    if (c) picked.push(c)
  }
  for (const c of adults) {
    if (picked.length >= 12) break
    if (!picked.includes(c)) picked.push(c)
  }
  // [from offset, to offset, base, extra lessons wanted beyond what is booked, accommodation]
  const plan: [number, number, BaseId | null, number, string][] = [
    [-5, 4, "perla", 3, "Хотел Перла Бийч"],
    [-3, 6, "perla", 4, "Apartment, Primorsko"],
    [-6, 1, "perla", 2, "Camping Perla"],
    [-2, 9, "silistar", 3, "Camping Silistar"],
    [-4, 2, "perla", 0, "Къща за гости „Морска“"],
    [-1, 5, null, 2, "Апартамент, Китен"],
    [1, 8, "perla", 5, "Hotel Primorsko Del Sol"],
    [2, 12, "silistar", 4, "Бунгало, Силистар"],
    [-8, 0, "perla", 1, "Хотел Бряг"],
    [0, 7, "perla", 3, "Airbnb, Primorsko"],
    [3, 10, "perla", 6, "Вила „Слънце“"],
    [-3, 3, "silistar", 2, "Camping Silistar"],
  ]
  picked.forEach((c, i) => {
    const p = plan[i % plan.length]!
    const stay: Stay = {
      id: `stay-seed-${i + 1}`,
      clientId: c.id,
      baseId: p[2],
      from: addDays(D, p[0]),
      to: addDays(D, p[1]),
      accommodation: p[4],
      lessonsWanted: 0,
      note: "",
    }
    if (db.stays.some((s) => s.clientId === c.id && s.from <= stay.to && stay.from <= s.to)) return
    stay.lessonsWanted = lessonsBookedInStay(db, stay) + p[3]
    db.stays.push(stay)
  })
  // Availability for some of them: explicit days (the others are available every day of the stay).
  const avail: [number, number, LessonAvailability["part"], string][] = [
    [0, 0, "morning", "Следобед с децата"],
    [0, 1, "afternoon", ""],
    [0, 3, "all", ""],
    [1, 0, "afternoon", "Works remotely until 13:00"],
    [1, 2, "all", ""],
    [3, 0, "morning", ""],
    [3, 1, "morning", ""],
    [5, 0, "all", ""],
    [5, 2, "afternoon", ""],
    [9, 0, "morning", ""],
    [9, 1, "all", ""],
  ]
  for (const [ci, offset, part, note] of avail) {
    const c = picked[ci]
    if (!c) continue
    const date = addDays(D, offset)
    if (!stayOn(db, c.id, date) || db.availability.some((a) => a.clientId === c.id && a.date === date)) continue
    db.availability.push({ id: `avl-seed-${ci}-${offset}`, clientId: c.id, date, part, note })
  }
}
