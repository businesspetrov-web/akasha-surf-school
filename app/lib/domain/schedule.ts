// app/lib/domain/schedule.ts
// Read helpers for the staff day board and the dashboard: board columns per instructor, instructor
// load, equipment left per hour, and the operational alerts (confirmations, rentals ending, umbrella
// holds, old debts, expiring packages, lesson reminders). Pure functions over the Db, plus one
// write (`sendReminders`) that puts the simulated reminders into the outbox.
import type { BaseId, Booking, Client, Db, EquipmentPool, Instructor, Package, Result, Role, Session, SlotBlock, SportId, UmbrellaReservation } from "@/types/domain"
import { addDays, fromMin, minutesUntil, overlaps, toMin } from "@/lib/time"
import { equipmentUsed, instructorBusy, sessionCapacity, sessionSpan } from "./availability"
import { rentalMinutesLeft } from "./bookings"
import { baseOf, clientName, fail, money, nowHm, ok, sportOf, today, type Actor } from "./core"
import { notify } from "./notify"

// One colour per sport on the board and in lists (the same sport is always the same colour).
export const SPORT_COLOR: Record<SportId, string> = {
  surf: "#2bb3b1",
  windsurf: "#6d5bd0",
  sup: "#2e7fe0",
  sup_yoga: "#d0506d",
  yoga: "#e08a2e",
  swimming: "#1f9bd1",
  kayak: "#3a9a4e",
  diving: "#3a2d5e",
}

// ---- visibility -------------------------------------------------------------------------------

// Money of the school (prices, totals, tabs, turnover) — never for instructors.
export function seesMoney(role: Role | null): boolean {
  return role === "manager" || role === "reception"
}

// Paid / unpaid status of a lesson: staff with money rights always, an instructor only on his own.
export function seesPaidOf(role: Role | null, myInstructorId: string | null, session: Pick<Session, "instructorId"> | null | undefined): boolean {
  if (seesMoney(role)) return true
  return role === "instructor" && !!session && !!myInstructorId && session.instructorId === myInstructorId
}

// Operational actions on a session (no-show, complete, move, transfer): reception / manager on any,
// an instructor only on his own lessons.
export function canWorkSession(role: Role | null, myInstructorId: string | null, session: Pick<Session, "instructorId"> | null | undefined): boolean {
  if (seesMoney(role)) return true
  return role === "instructor" && !!session && !!myInstructorId && session.instructorId === myInstructorId
}

// ---- sessions ---------------------------------------------------------------------------------

export function sessionBookings(db: Db, sessionId: string, includeCancelled = false): Booking[] {
  return db.bookings.filter((b) => b.sessionId === sessionId && (includeCancelled || b.status !== "cancelled"))
}

export type PaidState = "paid" | "partial" | "unpaid" | "none"

export function paidState(bookings: Booking[]): PaidState {
  const live = bookings.filter((b) => b.status !== "cancelled")
  if (live.length === 0) return "none"
  const paid = live.filter((b) => b.paidBy !== "unpaid").length
  if (paid === live.length) return "paid"
  return paid === 0 ? "unpaid" : "partial"
}

export function instructorOfBooking(db: Db, b: Booking): Instructor | undefined {
  const s = b.sessionId ? db.sessions.find((x) => x.id === b.sessionId) : undefined
  return s ? db.instructors.find((i) => i.id === s.instructorId) : undefined
}

export interface BoardSession {
  session: Session
  bookings: Booking[]
  seats: number
  capacity: number
  paid: PaidState
  pendingConfirm: boolean
  offsetMin: number // minutes from the base's opening time
  lengthMin: number
}

export interface BoardColumn {
  instructor: Instructor
  sessions: BoardSession[]
  busyMin: number
}

export interface DayBoard {
  baseId: BaseId
  date: string
  open: string
  close: string
  hours: string[] // row labels, "09:00" … "18:00"
  columns: BoardColumn[]
  blocks: SlotBlock[]
}

export function boardSession(db: Db, s: Session, openMin: number): BoardSession {
  const bookings = sessionBookings(db, s.id)
  return {
    session: s,
    bookings,
    seats: bookings.filter((b) => b.status !== "no_show").reduce((n, b) => n + b.seats, 0),
    capacity: sessionCapacity(db, s),
    paid: paidState(bookings),
    pendingConfirm: bookings.some((b) => b.status === "booked" && b.instructorChosen && !b.instructorConfirmed),
    offsetMin: toMin(s.start) - openMin,
    lengthMin: s.durationMin,
  }
}

// The day board of one base: a column per instructor of the base (plus anybody who has a lesson
// there that day), cancelled sessions left out.
export function dayBoard(db: Db, baseId: BaseId, date: string): DayBoard {
  const base = baseOf(db, baseId)
  const openMin = toMin(base.open)
  const closeMin = toMin(base.close)
  const sessions = db.sessions.filter((s) => s.baseId === baseId && s.date === date && s.status !== "cancelled")
  const ids = new Set(sessions.map((s) => s.instructorId))
  const instructors = db.instructors.filter((i) => (i.active && i.baseIds.includes(baseId)) || ids.has(i.id))
  const columns = instructors.map((instructor) => {
    const mine = sessions.filter((s) => s.instructorId === instructor.id).sort((a, b) => a.start.localeCompare(b.start))
    return {
      instructor,
      sessions: mine.map((s) => boardSession(db, s, openMin)),
      busyMin: mine.reduce((n, s) => n + s.durationMin, 0),
    }
  })
  const hours: string[] = []
  for (let m = openMin; m < closeMin; m += 60) hours.push(fromMin(m))
  return {
    baseId,
    date,
    open: base.open,
    close: base.close,
    hours,
    columns,
    blocks: db.blocks.filter((b) => b.baseId === baseId && b.date === date).sort((a, b) => a.start.localeCompare(b.start)),
  }
}

// Minutes an instructor is free inside [from, to) on a date (any base counts as busy).
export function instructorFreeMinutes(db: Db, instructorId: string, date: string, from: number, to: number): number {
  if (to <= from) return 0
  const busy = db.sessions
    .filter((s) => s.instructorId === instructorId && s.date === date && s.status !== "cancelled")
    .map((s) => sessionSpan(s))
    .map(([a, e]) => [Math.max(a, from), Math.min(e, to)] as [number, number])
    .filter(([a, e]) => e > a)
    .sort((x, y) => x[0] - y[0])
  let taken = 0
  let cursor = from
  for (const [a, e] of busy) {
    const start = Math.max(a, cursor)
    if (e > start) {
      taken += e - start
      cursor = e
    }
  }
  return to - from - taken
}

// Free instructor-hours at a base for the rest of the day (from `fromHm`, default the opening).
export function freeInstructorHours(db: Db, baseId: BaseId, date: string, fromHm?: string): number {
  const base = baseOf(db, baseId)
  const from = Math.max(toMin(base.open), fromHm ? toMin(fromHm) : 0)
  const to = toMin(base.close)
  const mins = db.instructors
    .filter((i) => i.active && i.baseIds.includes(baseId))
    .reduce((n, i) => n + instructorFreeMinutes(db, i.id, date, from, to), 0)
  return Math.round((mins / 60) * 10) / 10
}

export interface InstructorLoad {
  instructor: Instructor
  sessions: number
  busyMin: number
  freeMin: number
}

export function instructorLoad(db: Db, baseId: BaseId, date: string): InstructorLoad[] {
  const base = baseOf(db, baseId)
  const [from, to] = [toMin(base.open), toMin(base.close)]
  return db.instructors
    .filter((i) => i.active && i.baseIds.includes(baseId))
    .map((instructor) => {
      const free = instructorFreeMinutes(db, instructor.id, date, from, to)
      const sessions = db.sessions.filter((s) => s.instructorId === instructor.id && s.date === date && s.baseId === baseId && s.status !== "cancelled")
      return { instructor, sessions: sessions.length, busyMin: to - from - free, freeMin: free }
    })
}

// Instructors a session can be handed to: teach the sport at the base and are free at that time.
export function transferCandidates(db: Db, sessionId: string): Instructor[] {
  const s = db.sessions.find((x) => x.id === sessionId)
  if (!s) return []
  const [from, to] = sessionSpan(s)
  return db.instructors.filter(
    (i) => i.active && i.id !== s.instructorId && i.baseIds.includes(s.baseId) && i.sports.includes(s.sportId) && !instructorBusy(db, i.id, s.date, from, to, s.id),
  )
}

// ---- equipment --------------------------------------------------------------------------------

export interface PoolUse {
  pool: EquipmentPool
  used: number
  free: number
}

export function equipmentAt(db: Db, baseId: BaseId, date: string, hm: string, durationMin = 60): PoolUse[] {
  const from = toMin(hm)
  return db.pools
    .filter((p) => p.baseId === baseId)
    .map((pool) => {
      const used = Math.min(pool.qty, equipmentUsed(db, pool.id, date, from, from + durationMin))
      return { pool, used, free: Math.max(0, pool.qty - used) }
    })
}

// Share of all boards / kayaks of the base that are out right now (0–100).
export function utilisationAt(db: Db, baseId: BaseId, date: string, hm: string): number {
  const uses = equipmentAt(db, baseId, date, hm, 1)
  const total = uses.reduce((n, u) => n + u.pool.qty, 0)
  if (total === 0) return 0
  return Math.round((uses.reduce((n, u) => n + u.used, 0) / total) * 100)
}

// ---- dashboard lists --------------------------------------------------------------------------

export function upcomingSessions(db: Db, baseId: BaseId, date: string, afterHm: string, limit = 8, instructorId?: string | null): Session[] {
  const after = toMin(afterHm)
  return db.sessions
    .filter(
      (s) =>
        s.baseId === baseId &&
        s.date === date &&
        s.status === "scheduled" &&
        sessionSpan(s)[1] > after &&
        (!instructorId || s.instructorId === instructorId),
    )
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, limit)
}

// Bookings with a chosen instructor still waiting for reception's confirmation.
export function pendingConfirmations(db: Db, baseId: BaseId): Booking[] {
  const d = today(db)
  return db.bookings
    .filter((b) => b.baseId === baseId && b.kind === "lesson" && b.status === "booked" && b.instructorChosen && !b.instructorConfirmed && b.date >= d)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
}

export interface RentalAlert {
  booking: Booking
  minutesLeft: number
}

// Fixed rentals that end within `withinMin` minutes, or are already overdue.
export function rentalAlerts(db: Db, baseId: BaseId, withinMin = 5): RentalAlert[] {
  const out: RentalAlert[] = []
  for (const b of db.bookings) {
    if (b.baseId !== baseId || b.kind !== "rental" || b.status !== "booked") continue
    const left = rentalMinutesLeft(db, b)
    if (left === null || left > withinMin) continue
    if (minutesUntil(db.settings.demoNow, b.date, b.start) > 0) continue // not started yet
    out.push({ booking: b, minutesLeft: left })
  }
  return out.sort((a, b) => a.minutesLeft - b.minutesLeft)
}

// Umbrella reservations past their hold (arrive-by + hold minutes, or the manual extension).
export function overdueUmbrellas(db: Db, baseId: BaseId): { reservation: UmbrellaReservation; number: number; releaseAt: string }[] {
  const d = today(db)
  const now = toMin(nowHm(db))
  const out: { reservation: UmbrellaReservation; number: number; releaseAt: string }[] = []
  for (const r of db.umbrellaReservations) {
    if (r.date !== d || r.status !== "reserved") continue
    const spot = db.spots.find((s) => s.id === r.spotId)
    if (!spot || spot.baseId !== baseId) continue
    const releaseAt = r.extendedUntil ?? fromMin(toMin(r.arriveBy) + db.settings.umbrellaHoldMinutes)
    if (now >= toMin(releaseAt)) out.push({ reservation: r, number: spot.number, releaseAt })
  }
  return out.sort((a, b) => a.releaseAt.localeCompare(b.releaseAt))
}

// Clients with unpaid lines from previous days (at this base, or anywhere when baseId is null).
export function oldDebtors(db: Db, baseId: BaseId | null): { client: Client; oldDue: number }[] {
  const d = today(db)
  const sums = new Map<string, number>()
  const atBase = new Set<string>()
  for (const e of db.tab) {
    if (!e.clientId || e.paymentId || e.date >= d) continue
    sums.set(e.clientId, (sums.get(e.clientId) ?? 0) + e.amount)
    if (!baseId || e.baseId === baseId) atBase.add(e.clientId)
  }
  const out: { client: Client; oldDue: number }[] = []
  for (const [id, sum] of sums) {
    const client = db.clients.find((c) => c.id === id && !c.deleted)
    if (!client || !atBase.has(id) || money(sum) <= 0) continue
    out.push({ client, oldDue: money(sum) })
  }
  return out.sort((a, b) => b.oldDue - a.oldDue)
}

// Packages with hours left that expire within `days` days (today included).
export function expiringPackages(db: Db, days = 2): Package[] {
  const d = today(db)
  const until = addDays(d, days)
  return db.packages
    .filter((p) => p.validUntil >= d && p.validUntil <= until && p.usedHours < p.hours && !!db.clients.find((c) => c.id === p.clientId && !c.deleted))
    .sort((a, b) => a.validUntil.localeCompare(b.validUntil))
}

// ---- reminders (simulated) ----------------------------------------------------------------------

export type ReminderKind = "24h" | "2h"
export const REMINDER_SUBJECT: Record<ReminderKind, string> = { "24h": "email.reminder24", "2h": "email.reminder2" }
const REMINDER_OFFSET: Record<ReminderKind, number> = { "24h": 24 * 60, "2h": 2 * 60 }

export interface ReminderDue {
  booking: Booking
  kind: ReminderKind
  sendAt: string // "YYYY-MM-DDTHH:MM"
  inMin: number // minutes until the send time (negative = should already have gone out)
}

export function reminderSent(db: Db, bookingId: string, kind: ReminderKind): boolean {
  return db.notifications.some((n) => n.refId === bookingId && n.subject === REMINDER_SUBJECT[kind])
}

// Lesson reminders (24h and 2h before the start) that are due within `horizonMin` minutes and have
// not gone out yet. The lesson itself must still be ahead.
export function remindersDue(db: Db, baseId: BaseId | null, horizonMin = 180): ReminderDue[] {
  const now = db.settings.demoNow
  const out: ReminderDue[] = []
  for (const b of db.bookings) {
    if (b.kind !== "lesson" || b.status !== "booked" || (baseId && b.baseId !== baseId)) continue
    const toStart = minutesUntil(now, b.date, b.start)
    if (toStart <= 0) continue
    for (const kind of ["24h", "2h"] as ReminderKind[]) {
      const inMin = toStart - REMINDER_OFFSET[kind]
      if (inMin > horizonMin) continue
      // A 24h reminder for a lesson booked less than 24h ahead makes no sense any more once the 2h one is due.
      if (kind === "24h" && toStart <= REMINDER_OFFSET["2h"]) continue
      if (reminderSent(db, b.id, kind)) continue
      const startAbs = toMin(b.start) - REMINDER_OFFSET[kind]
      const dayShift = Math.floor(startAbs / 1440)
      const sendAt = `${addDays(b.date, dayShift)}T${fromMin(((startAbs % 1440) + 1440) % 1440)}`
      out.push({ booking: b, kind, sendAt, inMin })
    }
  }
  return out.sort((a, b) => a.sendAt.localeCompare(b.sendAt))
}

// Sends (records in the outbox) every reminder whose time has come. Staff only.
export function sendReminders(db: Db, actor: Actor, baseId: BaseId | null): Result<number> {
  if (actor.role === "client") return fail("common.forbidden")
  const due = remindersDue(db, baseId, 0)
  for (const r of due) {
    const b = r.booking
    notify(db, {
      channel: r.kind === "2h" ? "sms" : "email",
      audience: "client",
      to: b.clientId,
      subject: REMINDER_SUBJECT[r.kind],
      body: `${b.code} · ${sportOf(db, b.sportId).name.bg} · ${b.date} ${b.start} · ${clientName(db, b.clientId)}`,
      refId: b.id,
    })
  }
  return ok(due.length)
}

// Does a booking overlap a time window? (used by blocks and the board)
export function bookingOverlaps(b: Pick<Booking, "start" | "durationMin">, from: number, to: number, closeMin: number): boolean {
  const a = toMin(b.start)
  const e = b.durationMin === null ? closeMin : a + b.durationMin
  return overlaps(from, to, a, e)
}
