// app/lib/domain/workload.ts
// Read helpers for the schedule's week and month views and the instructor workload panel: period
// ranges (day / week / month), the week grid, the month calendar with per-day utilisation, and the
// per-instructor workload (lessons, hours, participants, % of the hours the instructor is available).
// Pure functions over the Db — no writes.
import type { BaseId, Db, Instructor, Session, SlotBlock } from "@/types/domain"
import { addDays, dateRange, toMin } from "@/lib/time"
import { isDayOff } from "./availability"
import { baseOf } from "./core"
import { sessionBookings } from "./schedule"

export type ScheduleView = "day" | "week" | "month"

// Above this share of the available hours an instructor is shown as overloaded.
export const OVERLOAD_PCT = 85

// ---- periods ----------------------------------------------------------------------------------

// Monday of the ISO week containing the date.
export function weekStart(date: string): string {
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay() // 0 = Sunday
  return addDays(date, -((dow + 6) % 7))
}

export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`
}

export function monthEnd(date: string): string {
  const [y, m] = date.split("-").map(Number)
  const last = new Date(Date.UTC(y ?? 2000, m ?? 1, 0)).getUTCDate()
  return `${date.slice(0, 7)}-${String(last).padStart(2, "0")}`
}

// Same day of the next / previous month, clamped to the month's length (31.01 + 1 → 28.02).
export function addMonths(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number)
  const first = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1 + n, 1))
  const iso = first.toISOString().slice(0, 10)
  const day = Math.min(d ?? 1, Number(monthEnd(iso).slice(8, 10)))
  return `${iso.slice(0, 8)}${String(day).padStart(2, "0")}`
}

export function periodRange(view: ScheduleView, date: string): { from: string; to: string } {
  if (view === "week") {
    const from = weekStart(date)
    return { from, to: addDays(from, 6) }
  }
  if (view === "month") return { from: monthStart(date), to: monthEnd(date) }
  return { from: date, to: date }
}

// Next / previous anchor date for the toolbar arrows.
export function shiftPeriod(view: ScheduleView, date: string, dir: 1 | -1): string {
  if (view === "week") return addDays(date, 7 * dir)
  if (view === "month") return addMonths(date, dir)
  return addDays(date, dir)
}

// ---- shared pieces ----------------------------------------------------------------------------

function liveSessions(db: Db, baseId: BaseId, from: string, to: string): Session[] {
  return db.sessions.filter((s) => s.baseId === baseId && s.date >= from && s.date <= to && s.status !== "cancelled")
}

// People actually in the session (no-shows do not count).
export function sessionParticipants(db: Db, sessionId: string): number {
  return sessionBookings(db, sessionId)
    .filter((b) => b.status !== "no_show")
    .reduce((n, b) => n + b.seats, 0)
}

// The instructors of a base in a period: active instructors of the base plus anybody who teaches
// there in the period.
export function baseInstructors(db: Db, baseId: BaseId, from: string, to: string): Instructor[] {
  const ids = new Set(liveSessions(db, baseId, from, to).map((s) => s.instructorId))
  return db.instructors.filter((i) => (i.active && i.baseIds.includes(baseId)) || ids.has(i.id))
}

function openMinutes(db: Db, baseId: BaseId): number {
  const base = baseOf(db, baseId)
  return Math.max(0, toMin(base.close) - toMin(base.open))
}

const round1 = (n: number): number => Math.round(n * 10) / 10

// ---- workload ---------------------------------------------------------------------------------

export interface InstructorWorkload {
  instructor: Instructor
  lessons: number
  minutes: number
  hours: number // 90-minute lesson = 1.5
  participants: number
  daysInPeriod: number
  daysOff: number
  workingDays: number
  availableHours: number // opening hours × working days
  pct: number // hours / available hours, 0–100+ (rounded)
  overload: boolean
}

// Workload of every instructor of the base in [from, to]. Available hours = the base's opening
// hours × the days of the period minus the instructor's days off.
export function instructorWorkload(db: Db, baseId: BaseId, from: string, to: string): InstructorWorkload[] {
  const days = dateRange(from, to)
  const dayMin = openMinutes(db, baseId)
  const sessions = liveSessions(db, baseId, from, to)
  return baseInstructors(db, baseId, from, to)
    .map((instructor) => {
      const mine = sessions.filter((s) => s.instructorId === instructor.id)
      const minutes = mine.reduce((n, s) => n + s.durationMin, 0)
      const daysOff = days.filter((d) => isDayOff(db, instructor.id, d)).length
      const workingDays = days.length - daysOff
      const availableMin = workingDays * dayMin
      const pct = availableMin > 0 ? Math.round((minutes / availableMin) * 100) : minutes > 0 ? 100 : 0
      return {
        instructor,
        lessons: mine.length,
        minutes,
        hours: round1(minutes / 60),
        participants: mine.reduce((n, s) => n + sessionParticipants(db, s.id), 0),
        daysInPeriod: days.length,
        daysOff,
        workingDays,
        availableHours: round1(availableMin / 60),
        pct,
        overload: pct > OVERLOAD_PCT,
      }
    })
    .sort((a, b) => b.pct - a.pct || a.instructor.name.localeCompare(b.instructor.name))
}

// ---- day summaries (month view) -----------------------------------------------------------------

export interface DaySummary {
  date: string
  lessons: number
  participants: number
  busyMin: number
  capacityMin: number // opening minutes × instructors working that day
  utilisation: number // busy / capacity, 0–100
  blocks: SlotBlock[]
  hasCamp: boolean
  hasBlock: boolean
  offInstructors: Instructor[]
}

export function daySummary(db: Db, baseId: BaseId, date: string): DaySummary {
  const sessions = liveSessions(db, baseId, date, date)
  const instructors = db.instructors.filter((i) => i.active && i.baseIds.includes(baseId))
  const working = instructors.filter((i) => !isDayOff(db, i.id, date))
  const capacityMin = working.length * openMinutes(db, baseId)
  const busyMin = sessions.reduce((n, s) => n + s.durationMin, 0)
  const blocks = db.blocks.filter((b) => b.baseId === baseId && b.date === date).sort((a, b) => a.start.localeCompare(b.start))
  return {
    date,
    lessons: sessions.length,
    participants: sessions.reduce((n, s) => n + sessionParticipants(db, s.id), 0),
    busyMin,
    capacityMin,
    utilisation: capacityMin > 0 ? Math.min(100, Math.round((busyMin / capacityMin) * 100)) : 0,
    blocks,
    hasCamp: blocks.some((b) => b.kind === "camp"),
    hasBlock: blocks.some((b) => b.kind === "block"),
    offInstructors: instructors.filter((i) => isDayOff(db, i.id, date)),
  }
}

export interface MonthCell {
  date: string
  inMonth: boolean
  summary: DaySummary
}

// The month calendar: whole weeks Monday–Sunday covering the month (days of the neighbouring months
// are included, flagged `inMonth: false`).
export function monthGrid(db: Db, baseId: BaseId, date: string): MonthCell[][] {
  const first = monthStart(date)
  const last = monthEnd(date)
  const start = weekStart(first)
  const end = addDays(weekStart(last), 6)
  const weeks: MonthCell[][] = []
  let week: MonthCell[] = []
  for (const d of dateRange(start, end)) {
    week.push({ date: d, inMonth: d >= first && d <= last, summary: daySummary(db, baseId, d) })
    if (week.length === 7) {
      weeks.push(week)
      week = []
    }
  }
  return weeks
}

// ---- week grid --------------------------------------------------------------------------------

export interface WeekSession {
  session: Session
  instructor: Instructor | undefined
  participants: number
}

export interface WeekDay {
  date: string
  sessions: WeekSession[]
  blocks: SlotBlock[]
  offInstructors: Instructor[]
}

// Seven days Monday–Sunday of the week containing `date`. `instructorIds` (when not empty) keeps
// only those instructors' sessions.
export function weekGrid(db: Db, baseId: BaseId, date: string, instructorIds: string[] = []): WeekDay[] {
  const from = weekStart(date)
  const instructors = db.instructors.filter((i) => i.active && i.baseIds.includes(baseId))
  return dateRange(from, addDays(from, 6)).map((d) => ({
    date: d,
    sessions: liveSessions(db, baseId, d, d)
      .filter((s) => instructorIds.length === 0 || instructorIds.includes(s.instructorId))
      .sort((a, b) => a.start.localeCompare(b.start) || a.instructorId.localeCompare(b.instructorId))
      .map((session) => ({
        session,
        instructor: db.instructors.find((i) => i.id === session.instructorId),
        participants: sessionParticipants(db, session.id),
      })),
    blocks: db.blocks.filter((b) => b.baseId === baseId && b.date === d).sort((a, b) => a.start.localeCompare(b.start)),
    offInstructors: instructors.filter((i) => isDayOff(db, i.id, d) && (instructorIds.length === 0 || instructorIds.includes(i.id))),
  }))
}

// Side-by-side layout for overlapping sessions in one day column: each session gets a lane index
// and the number of lanes of its overlap cluster.
export function layoutLanes(sessions: Pick<Session, "id" | "start" | "durationMin">[]): Record<string, { lane: number; lanes: number }> {
  const sorted = [...sessions].sort((a, b) => toMin(a.start) - toMin(b.start))
  const out: Record<string, { lane: number; lanes: number }> = {}
  let cluster: { id: string; end: number; lane: number }[] = []
  let clusterEnd = -1
  const flush = (): void => {
    const lanes = cluster.reduce((n, c) => Math.max(n, c.lane + 1), 0)
    for (const c of cluster) out[c.id] = { lane: c.lane, lanes }
    cluster = []
  }
  for (const s of sorted) {
    const a = toMin(s.start)
    const e = a + s.durationMin
    if (cluster.length && a >= clusterEnd) flush()
    const busy = new Set(cluster.filter((c) => c.end > a).map((c) => c.lane))
    let lane = 0
    while (busy.has(lane)) lane++
    cluster.push({ id: s.id, end: e, lane })
    clusterEnd = Math.max(clusterEnd, e)
  }
  if (cluster.length) flush()
  return out
}
