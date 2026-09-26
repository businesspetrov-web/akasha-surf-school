// app/lib/domain/booking-flow.ts
// Pure read-only helpers for the client website: what the booking wizard may offer (dates, sports,
// packages, rental windows), what a rental costs, and how the client account groups its bookings.
// Nothing here writes to the db — every write still goes through bookings.ts / clients.ts / tab.ts.
import type { BaseId, Booking, Client, Db, Level, LessonType, Notification, Package, Sport, SportId } from "@/types/domain"
import { addDays, daysBetween, fromMin, minutesUntil, toMin } from "@/lib/time"
import { equipmentLeft, equipmentFor } from "./availability"
import { baseOf, inSeason, money, sportOf, tierFor, today } from "./core"
import { rentalPrice, rentalUnit, type RentalMode } from "./pricing"
import { childrenOf } from "./clients"

export const BOOKING_WINDOW_DAYS = 14
export const PACKAGE_WARN_DAYS = 2

// The next `days` dates from the demo clock that fall inside the season.
export function bookableDates(db: Db, days = BOOKING_WINDOW_DAYS): string[] {
  const out: string[] = []
  const from = today(db)
  for (let i = 0; i < days; i++) {
    const d = addDays(from, i)
    if (inSeason(db, d)) out.push(d)
  }
  return out
}

export function lessonSportsAt(db: Db, baseId: BaseId): Sport[] {
  return db.sports.filter((s) => s.lesson && s.bases.includes(baseId))
}

export function rentalSportsAt(db: Db, baseId: BaseId): Sport[] {
  return db.sports.filter((s) => s.rental && s.bases.includes(baseId))
}

// Lowest per-person lesson price of a sport ("from €X"); for rental-only sports the hourly rate.
export function fromPrice(db: Db, sportId: SportId): number | null {
  const sport = sportOf(db, sportId)
  if (sport.flatPrice !== undefined) return sport.flatPrice
  const rows = db.prices.filter((p) => p.sportId === sportId)
  if (rows.length > 0) return Math.min(...rows.map((r) => r.single))
  if (sport.rental) {
    const hours = sport.equipment.map((kind) => rentalUnit(db, kind, tierFor(kind, "beginner", sport)).hour)
    return hours.length > 0 ? money(hours.reduce((a, b) => a + b, 0)) : null
  }
  return null
}

// The lesson type the wizard should use for `seats` people: 1–2 may be private, 3+ is always group.
export function lessonTypeFor(sport: Sport, wanted: LessonType, seats: number): LessonType {
  if (sport.groupOnly) return "group"
  if (seats > 2) return "group"
  return wanted
}

export function maxSeats(sport: Sport, type: LessonType): number {
  return type === "individual" ? 2 : sport.groupMax
}

// Packages the client may spend on this lesson (same sport and type, hours left, valid that day).
export function usablePackages(db: Db, clientId: string, q: { sportId: SportId; type: LessonType; date?: string }): Package[] {
  const on = q.date ?? today(db)
  return db.packages.filter(
    (p) => p.clientId === clientId && p.sportId === q.sportId && p.type === q.type && p.usedHours < p.hours && p.validUntil >= on,
  )
}

export function packageHoursLeft(p: Package): number {
  return Math.max(0, p.hours - p.usedHours)
}

// Warn when a package with hours left expires within two days (the same rule the reminders use).
export function packageExpiringSoon(db: Db, p: Package): boolean {
  const left = daysBetween(today(db), p.validUntil)
  return packageHoursLeft(p) > 0 && left >= 0 && left <= PACKAGE_WARN_DAYS
}

// ---- Rentals ------------------------------------------------------------------------------------

// Hourly start times a client can still pick online for a rental on `date`.
export function rentalStarts(db: Db, baseId: BaseId, date: string): string[] {
  const base = baseOf(db, baseId)
  const out: string[] = []
  for (let m = toMin(base.open); m + 60 <= toMin(base.close); m += 60) {
    const start = fromMin(m)
    if (minutesUntil(db.settings.demoNow, date, start) > 0) out.push(start)
  }
  return out
}

// Longest fixed rental (whole hours) that still ends by closing time.
export function maxRentalHours(db: Db, baseId: BaseId, start: string): number {
  return Math.max(0, Math.floor((toMin(baseOf(db, baseId).close) - toMin(start)) / 60))
}

export function rentalDuration(db: Db, baseId: BaseId, start: string, mode: Exclude<RentalMode, "open">, hours: number): number {
  return mode === "day" ? toMin(baseOf(db, baseId).close) - toMin(start) : Math.round(hours * 60)
}

// How many sets are still free for the whole window (the tightest pool decides).
export function rentalMaxQty(db: Db, q: { baseId: BaseId; sportId: SportId; level: Level; date: string; start: string; durationMin: number }): number {
  const equip = equipmentFor(db, q.baseId, q.sportId, q.level, 1)
  if (!equip.ok || equip.value.length === 0) return 0
  const from = toMin(q.start)
  return Math.max(0, Math.min(...equip.value.map((u) => equipmentLeft(db, u.poolId, q.date, from, from + q.durationMin))))
}

export interface RentalQuote {
  rental: number
  insurance: number
  total: number
}

// Same arithmetic as createRental: rental price + a non-refundable insurance per item.
export function rentalQuote(
  db: Db,
  q: { sportId: SportId; level: Level; qty: number; mode: Exclude<RentalMode, "open">; hours: number; insurance: boolean },
): RentalQuote {
  const sport = sportOf(db, q.sportId)
  const kinds = sport.equipment.map((kind) => ({ kind, tier: tierFor(kind, q.level, sport) }))
  const rental = rentalPrice(db, kinds, q.qty, q.mode, q.hours)
  const insurance = q.insurance ? money(db.settings.rentalInsuranceFee * q.qty) : 0
  return { rental, insurance, total: money(rental + insurance) }
}

// ---- Account ------------------------------------------------------------------------------------

// The client and his children: whose bookings the account shows.
export function familyIds(db: Db, clientId: string): string[] {
  return [clientId, ...childrenOf(db, clientId).map((c) => c.id)]
}

function concerns(b: Booking, ids: string[]): boolean {
  return ids.includes(b.clientId) || b.participants.some((p) => p.clientId !== null && ids.includes(p.clientId))
}

// Still ahead or running now (an open rental counts until the end of its day).
function notOverYet(db: Db, b: Booking): boolean {
  if (b.durationMin === null) return b.date >= today(db)
  return minutesUntil(db.settings.demoNow, b.date, fromMin(toMin(b.start) + b.durationMin)) > 0
}

export function upcomingBookings(db: Db, clientId: string): Booking[] {
  const ids = familyIds(db, clientId)
  return db.bookings
    .filter((b) => b.status === "booked" && concerns(b, ids) && notOverYet(db, b))
    .sort((a, b) => `${a.date} ${a.start}`.localeCompare(`${b.date} ${b.start}`))
}

export function pastBookings(db: Db, clientId: string): Booking[] {
  const ids = familyIds(db, clientId)
  const upcoming = new Set(upcomingBookings(db, clientId).map((b) => b.id))
  return db.bookings
    .filter((b) => concerns(b, ids) && !upcoming.has(b.id))
    .sort((a, b) => `${b.date} ${b.start}`.localeCompare(`${a.date} ${a.start}`))
}

export interface SelfChange {
  allowed: boolean // the client may move/cancel himself
  unlocked: boolean // bad weather: reception unlocked self-rebooking
  minutesLeft: number
}

// Free up to `cancelHours` before the start; later only via the team — unless weather unlocked it.
export function selfChange(db: Db, b: Booking): SelfChange {
  const minutesLeft = minutesUntil(db.settings.demoNow, b.date, b.start)
  const s = b.sessionId ? db.sessions.find((x) => x.id === b.sessionId) : undefined
  const unlocked = s?.rebookUnlocked ?? false
  const allowed = b.status === "booked" && (unlocked || minutesLeft >= db.settings.cancelHours * 60)
  return { allowed, unlocked, minutesLeft }
}

// The client's own mailbox: e-mails addressed to his id or his e-mail address.
export function clientInbox(db: Db, client: Pick<Client, "id" | "email">): Notification[] {
  const email = client.email.trim().toLowerCase()
  return db.notifications
    .filter((n) => n.audience === "client" && (n.to === client.id || (email !== "" && n.to.toLowerCase() === email)))
    .sort((a, b) => b.at.localeCompare(a.at))
}

// ---- Mock card form (no real payment) -----------------------------------------------------------

export function formatCardNumber(raw: string): string {
  return raw
    .replace(/\D/g, "")
    .slice(0, 19)
    .replace(/(\d{4})(?=\d)/g, "$1 ")
}

export function cardNumberValid(raw: string): boolean {
  const digits = raw.replace(/\s/g, "")
  return /^\d{13,19}$/.test(digits)
}

export function formatExpiry(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 4)
  return d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d
}

// "MM/YY", a real month, not before the demo clock's month.
export function expiryValid(raw: string, now: string): boolean {
  const m = /^(\d{2})\/(\d{2})$/.exec(raw.trim())
  if (!m) return false
  const month = Number(m[1])
  const year = 2000 + Number(m[2])
  if (month < 1 || month > 12) return false
  const ny = Number(now.slice(0, 4))
  const nm = Number(now.slice(5, 7))
  return year > ny || (year === ny && month >= nm)
}

export function cvcValid(raw: string): boolean {
  return /^\d{3,4}$/.test(raw.trim())
}
