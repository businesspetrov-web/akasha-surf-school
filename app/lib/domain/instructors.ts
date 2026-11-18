// app/lib/domain/instructors.ts
// Instructors as people the manager runs: days off (which block bookings — see isDayOff in
// availability.ts), commission % per lesson type, today's status and the monthly commission
// estimate that the manager saves as a CommissionClose (one per instructor per month).
import type { CommissionClose, Db, Instructor, LessonType, Result, Session } from "@/types/domain"
import { uid } from "@/lib/ids"
import { addDays, toMin } from "@/lib/time"
import { fail, isManager, money, nowHm, ok, stamp, today, type Actor } from "./core"

export const DEFAULT_COMMISSION: Record<LessonType, number> = { individual: 30, group: 25 }

const DATE = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

function instructorOf(db: Db, id: string): Instructor | undefined {
  return db.instructors.find((i) => i.id === id)
}

export function commissionOf(ins: Instructor): Record<LessonType, number> {
  return { individual: ins.commission?.individual ?? DEFAULT_COMMISSION.individual, group: ins.commission?.group ?? DEFAULT_COMMISSION.group }
}

// Non-cancelled sessions of one instructor on one day, in time order.
export function sessionsOn(db: Db, instructorId: string, date: string): Session[] {
  return db.sessions
    .filter((s) => s.instructorId === instructorId && s.date === date && s.status !== "cancelled")
    .sort((a, b) => a.start.localeCompare(b.start))
}

// ---- Days off ----------------------------------------------------------------------------------

// Replaces the instructor's days off with `dates`. A newly added day off is refused while the
// instructor still has lessons that day (they must be moved or transferred first).
export function setDaysOff(db: Db, actor: Actor, instructorId: string, dates: string[]): Result<string[]> {
  if (!isManager(actor)) return fail("common.forbidden")
  const ins = instructorOf(db, instructorId)
  if (!ins) return fail("session.noSuchInstructor")
  if (dates.some((d) => !DATE.test(d))) return fail("ins.dateInvalid")
  const next = [...new Set(dates)].sort()
  const before = new Set(ins.daysOff ?? [])
  for (const d of next) {
    if (before.has(d)) continue
    const busy = sessionsOn(db, instructorId, d).filter((s) => s.status === "scheduled")
    if (busy.length > 0) return fail("ins.dayOffConflict", { date: d, count: busy.length, name: ins.name })
  }
  ins.daysOff = next
  return ok(next)
}

// Convenience for the calendar: flip one date.
export function toggleDayOff(db: Db, actor: Actor, instructorId: string, date: string): Result<string[]> {
  const ins = instructorOf(db, instructorId)
  if (!ins) return fail("session.noSuchInstructor")
  const cur = ins.daysOff ?? []
  return setDaysOff(db, actor, instructorId, cur.includes(date) ? cur.filter((d) => d !== date) : [...cur, date])
}

// ---- Commission --------------------------------------------------------------------------------

export function setCommission(db: Db, actor: Actor, instructorId: string, c: { individual: number; group: number }): Result<Record<LessonType, number>> {
  if (!isManager(actor)) return fail("common.forbidden")
  const ins = instructorOf(db, instructorId)
  if (!ins) return fail("session.noSuchInstructor")
  for (const v of [c.individual, c.group]) {
    if (!Number.isFinite(v) || v < 0 || v > 100) return fail("ins.commissionRange")
  }
  ins.commission = { individual: money(c.individual), group: money(c.group) }
  return ok({ ...ins.commission })
}

// ---- Status today ------------------------------------------------------------------------------

export type InstructorState = "working" | "off" | "inactive" | "free-today"

export interface InstructorStatus {
  status: InstructorState
  lessons: number
  hours: number
  current: Session | null // in a lesson right now (only for today)
  next: Session | null // the next lesson still to start (only for today)
}

// "working" = has lessons that day, "free-today" = works but has nothing booked, "off" = day off,
// "inactive" = switched off in settings.
export function instructorStatus(db: Db, instructorId: string, date: string = today(db)): InstructorStatus {
  const ins = instructorOf(db, instructorId)
  const list = sessionsOn(db, instructorId, date)
  const lessons = list.length
  const hours = money(list.reduce((n, s) => n + s.durationMin, 0) / 60)
  let current: Session | null = null
  let next: Session | null = null
  if (date === today(db)) {
    const now = toMin(nowHm(db))
    current = list.find((s) => toMin(s.start) <= now && now < toMin(s.start) + s.durationMin) ?? null
    next = list.find((s) => toMin(s.start) > now) ?? null
  }
  let status: InstructorState
  if (!ins || !ins.active) status = "inactive"
  else if (ins.daysOff?.includes(date)) status = "off"
  else status = lessons > 0 ? "working" : "free-today"
  return { status, lessons, hours, current, next }
}

// Lessons per day for the instructor calendar strip.
export function dayLoad(db: Db, instructorId: string, from: string, days: number): { date: string; lessons: number; hours: number; off: boolean }[] {
  const ins = instructorOf(db, instructorId)
  const out = []
  for (let k = 0; k < days; k++) {
    const date = addDays(from, k)
    const list = sessionsOn(db, instructorId, date)
    out.push({ date, lessons: list.length, hours: money(list.reduce((n, s) => n + s.durationMin, 0) / 60), off: ins?.daysOff?.includes(date) ?? false })
  }
  return out
}

// ---- Monthly commission ------------------------------------------------------------------------

export interface CommissionLine {
  lessons: number
  hours: number
  participants: number
  revenue: number
  pct: number
  amount: number
}

export interface CommissionEstimate {
  instructorId: string
  month: string
  lessons: number
  hours: number
  participants: number
  revenue: number
  amount: number
  byType: Record<LessonType, CommissionLine>
}

// What one booking is worth to the lesson it sits in. A package lesson is valued at the package
// price divided by its hours (the booking that bought the package carries the whole package price).
export function lessonValue(db: Db, bookingId: string): number {
  const b = db.bookings.find((x) => x.id === bookingId)
  if (!b) return 0
  if (b.packageId) {
    const pkg = db.packages.find((p) => p.id === b.packageId)
    if (pkg && pkg.hours > 0) return money(pkg.price / pkg.hours)
  }
  return money(b.price)
}

// Revenue attributed to an instructor in a month: the lesson value of the booked / completed
// bookings in his non-cancelled sessions, and the commission on it by lesson type.
export function commissionFor(db: Db, instructorId: string, month: string): CommissionEstimate {
  const ins = instructorOf(db, instructorId)
  const pct = ins ? commissionOf(ins) : DEFAULT_COMMISSION
  const empty = (type: LessonType): CommissionLine => ({ lessons: 0, hours: 0, participants: 0, revenue: 0, pct: pct[type], amount: 0 })
  const byType: Record<LessonType, CommissionLine> = { individual: empty("individual"), group: empty("group") }
  for (const s of db.sessions) {
    if (s.instructorId !== instructorId || s.status === "cancelled" || s.date.slice(0, 7) !== month) continue
    const bks = db.bookings.filter((b) => b.sessionId === s.id && (b.status === "booked" || b.status === "completed"))
    if (bks.length === 0) continue
    const line = byType[s.type]
    line.lessons += 1
    line.hours += s.durationMin / 60
    line.participants += bks.reduce((n, b) => n + b.seats, 0)
    line.revenue += bks.reduce((n, b) => n + lessonValue(db, b.id), 0)
  }
  for (const line of Object.values(byType)) {
    line.hours = money(line.hours)
    line.revenue = money(line.revenue)
    line.amount = money((line.revenue * line.pct) / 100)
  }
  const lines = Object.values(byType)
  return {
    instructorId,
    month,
    lessons: lines.reduce((n, l) => n + l.lessons, 0),
    hours: money(lines.reduce((n, l) => n + l.hours, 0)),
    participants: lines.reduce((n, l) => n + l.participants, 0),
    revenue: money(lines.reduce((n, l) => n + l.revenue, 0)),
    amount: money(lines.reduce((n, l) => n + l.amount, 0)),
    byType,
  }
}

// Saves (or re-saves, replacing) the month's totals of one instructor.
export function saveMonth(db: Db, actor: Actor, instructorId: string, month: string): Result<CommissionClose> {
  if (!isManager(actor)) return fail("common.forbidden")
  if (!instructorOf(db, instructorId)) return fail("session.noSuchInstructor")
  if (!MONTH.test(month)) return fail("ins.monthInvalid")
  if (month > today(db).slice(0, 7)) return fail("ins.monthFuture")
  const est = commissionFor(db, instructorId, month)
  const close: CommissionClose = {
    id: uid("cc"),
    instructorId,
    month,
    lessons: est.lessons,
    hours: est.hours,
    revenue: est.revenue,
    amount: est.amount,
    savedAt: stamp(db),
    savedBy: actor.id,
  }
  db.commissionCloses = db.commissionCloses.filter((c) => !(c.instructorId === instructorId && c.month === month))
  db.commissionCloses.push(close)
  return ok(close)
}

export function savedMonth(db: Db, instructorId: string, month: string): CommissionClose | undefined {
  return db.commissionCloses.find((c) => c.instructorId === instructorId && c.month === month)
}

// ---- Demo data ---------------------------------------------------------------------------------

// Days off for two instructors in the coming week (on days they have no lessons), commission rates
// for some, and the saved totals of June 2026.
export function seedInstructors(db: Db): void {
  const now = today(db)
  // two instructors get days off in the coming week, on days without lessons (first who has room)
  let given = 0
  for (const id of ["ins-martin", "ins-kaloyan", "ins-nina", "ins-desi", "ins-stefan"]) {
    const ins = instructorOf(db, id)
    if (!ins || given >= 2) continue
    const off: string[] = []
    for (let k = 1; k <= 7 && off.length < 2; k++) {
      const d = addDays(now, k)
      if (sessionsOn(db, id, d).length === 0) off.push(d)
    }
    if (off.length === 0) continue
    ins.daysOff = off
    given += 1
  }
  const rates: [string, number, number][] = [
    ["ins-iva", 35, 25],
    ["ins-martin", 30, 20],
    ["ins-kaloyan", 32, 28],
  ]
  for (const [id, individual, group] of rates) {
    const ins = instructorOf(db, id)
    if (ins) ins.commission = { individual, group }
  }
  const june: [string, number, number, number][] = [
    ["ins-iva", 58, 58, 3480],
    ["ins-martin", 41, 41, 2870],
    ["ins-bobi", 36, 36, 1980],
    ["ins-kaloyan", 44, 44, 2420],
  ]
  for (const [id, lessons, hours, revenue] of june) {
    const ins = instructorOf(db, id)
    if (!ins) continue
    const pct = commissionOf(ins)
    // roughly 60 % of the revenue from individual lessons
    const amount = money((revenue * 0.6 * pct.individual + revenue * 0.4 * pct.group) / 100)
    db.commissionCloses.push({ id: `cc-2026-06-${id}`, instructorId: id, month: "2026-06", lessons, hours, revenue, amount, savedAt: "2026-07-01T10:15:00", savedBy: "st-manager" })
  }
}
