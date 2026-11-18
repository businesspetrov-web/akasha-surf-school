// app/lib/domain/availability.ts
// The heart of the system: a lesson slot is free only when an instructor (the leading constraint)
// AND the equipment are free at the same time. Lessons and rentals draw from one shared pool per
// base; the system reserves a count, the concrete board is picked on the beach.
import type { BaseId, Booking, Db, EquipUse, Instructor, Level, LessonType, Result, Session, SlotBlock, SportId } from "@/types/domain"
import { fromMin, minutesUntil, overlaps, toMin } from "@/lib/time"
import { baseOf, fail, ok, poolFor, sportOf, tierFor } from "./core"

export const INDIVIDUAL_MAX = 2

export function sessionSpan(s: Pick<Session, "start" | "durationMin">): [number, number] {
  const a = toMin(s.start)
  return [a, a + s.durationMin]
}

// An open rental occupies its equipment until it is returned (or until closing time).
export function bookingSpan(db: Db, b: Booking): [number, number] {
  const a = toMin(b.start)
  if (b.durationMin !== null) return [a, a + b.durationMin]
  if (b.returnedAt) return [a, Math.max(a + 1, toMin(b.returnedAt.slice(11, 16)))]
  return [a, toMin(baseOf(db, b.baseId).close)]
}

const OCCUPYING: Booking["status"][] = ["booked", "completed", "no_show"]

// Equipment one booking of `seats` people needs (windsurf = a board and a sail each).
export function equipmentFor(db: Db, baseId: BaseId, sportId: SportId, level: Level, seats: number): Result<EquipUse[]> {
  const sport = sportOf(db, sportId)
  const uses: EquipUse[] = []
  for (const kind of sport.equipment) {
    const pool = poolFor(db, baseId, kind, tierFor(kind, level, sport))
    if (!pool) return fail("avail.noEquipmentAtBase")
    uses.push({ poolId: pool.id, qty: seats })
  }
  return ok(uses)
}

export function equipmentUsed(db: Db, poolId: string, date: string, from: number, to: number, excludeBookingId?: string): number {
  let used = 0
  for (const b of db.bookings) {
    if (b.date !== date || b.id === excludeBookingId || !OCCUPYING.includes(b.status)) continue
    const [a, e] = bookingSpan(db, b)
    if (!overlaps(from, to, a, e)) continue
    for (const u of b.equipment) if (u.poolId === poolId) used += u.qty
  }
  for (const bl of db.blocks) {
    if (bl.date !== date || !overlaps(from, to, toMin(bl.start), toMin(bl.end))) continue
    for (const u of bl.equipment) if (u.poolId === poolId) used += u.qty
  }
  return used
}

export function equipmentFree(db: Db, uses: EquipUse[], date: string, from: number, to: number, excludeBookingId?: string): Result<true> {
  for (const u of uses) {
    const pool = db.pools.find((p) => p.id === u.poolId)
    if (!pool) return fail("avail.noEquipmentAtBase")
    const left = pool.qty - equipmentUsed(db, u.poolId, date, from, to, excludeBookingId)
    if (left < u.qty) return fail("avail.noEquipment", { left: Math.max(0, left) })
  }
  return ok(true)
}

export function equipmentLeft(db: Db, poolId: string, date: string, from: number, to: number): number {
  const pool = db.pools.find((p) => p.id === poolId)
  return pool ? pool.qty - equipmentUsed(db, poolId, date, from, to) : 0
}

export function blockAt(db: Db, baseId: BaseId, sportId: SportId | null, date: string, from: number, to: number): SlotBlock | null {
  return (
    db.blocks.find(
      (b) =>
        b.baseId === baseId &&
        b.date === date &&
        // camps block the slots too ("рецепцията блокира слотове и екипировка")
        (b.sports.length === 0 || (sportId !== null && b.sports.includes(sportId))) &&
        overlaps(from, to, toMin(b.start), toMin(b.end)),
    ) ?? null
  )
}

export function instructorBusy(db: Db, instructorId: string, date: string, from: number, to: number, excludeSessionId?: string): boolean {
  return db.sessions.some(
    (s) =>
      s.instructorId === instructorId &&
      s.date === date &&
      s.status !== "cancelled" &&
      s.id !== excludeSessionId &&
      overlaps(from, to, ...sessionSpan(s)),
  )
}

export function isDayOff(db: Db, instructorId: string, date: string): boolean {
  return db.instructors.find((i) => i.id === instructorId)?.daysOff?.includes(date) ?? false
}

export function instructorsFor(db: Db, baseId: BaseId, sportId: SportId): Instructor[] {
  return db.instructors.filter((i) => i.active && i.baseIds.includes(baseId) && i.sports.includes(sportId))
}

export function sessionsOfDay(db: Db, instructorId: string, date: string): number {
  return db.sessions.filter((s) => s.instructorId === instructorId && s.date === date && s.status !== "cancelled").length
}

// Automatic choice = the instructor with the fewest lessons that day (ties: alphabetical).
export function autoPickInstructor(db: Db, candidates: Instructor[], date: string): Instructor | undefined {
  return [...candidates].sort((a, b) => sessionsOfDay(db, a.id, date) - sessionsOfDay(db, b.id, date) || a.name.localeCompare(b.name))[0]
}

export function seatsTaken(db: Db, sessionId: string, excludeBookingId?: string): number {
  return db.bookings
    .filter((b) => b.sessionId === sessionId && b.id !== excludeBookingId && (b.status === "booked" || b.status === "completed"))
    .reduce((n, b) => n + b.seats, 0)
}

export function sessionCapacity(db: Db, s: Session): number {
  return s.type === "individual" ? INDIVIDUAL_MAX : sportOf(db, s.sportId).groupMax
}

export function slotStarts(db: Db, baseId: BaseId, sportId: SportId): string[] {
  const base = baseOf(db, baseId)
  const dur = sportOf(db, sportId).durationMin
  const out: string[] = []
  for (let m = toMin(base.open); m + dur <= toMin(base.close); m += 60) out.push(fromMin(m))
  return out
}

export interface SlotQuery {
  baseId: BaseId
  sportId: SportId
  level: Level
  type: LessonType
  seats: number
  date: string
  start?: string // only this start
  instructorId?: string | null // chosen instructor
  excludeBookingId?: string // when moving a booking
  staff?: boolean // staff may book in the past / outside online hours
}

export interface SlotOption {
  start: string
  available: boolean
  reason: string | null
  sessionId: string | null // join this existing group session
  instructorId: string | null
  seatsLeft: number
}

export function findSlots(db: Db, q: SlotQuery): SlotOption[] {
  const sport = sportOf(db, q.sportId)
  const starts = q.start ? [q.start] : slotStarts(db, q.baseId, q.sportId)
  const out: SlotOption[] = []
  const equip = equipmentFor(db, q.baseId, q.sportId, q.level, q.seats)
  const moving = q.excludeBookingId ? db.bookings.find((b) => b.id === q.excludeBookingId) : undefined

  for (const start of starts) {
    const from = toMin(start)
    const to = from + sport.durationMin
    const slot: SlotOption = { start, available: false, reason: null, sessionId: null, instructorId: null, seatsLeft: 0 }
    out.push(slot)

    if (!sport.bases.includes(q.baseId)) {
      slot.reason = "avail.notAtBase"
      continue
    }
    if (!equip.ok) {
      slot.reason = equip.error
      continue
    }
    if (!q.staff && minutesUntil(db.settings.demoNow, q.date, start) <= 0) {
      slot.reason = "avail.past"
      continue
    }
    if (blockAt(db, q.baseId, q.sportId, q.date, from, to)) {
      slot.reason = "avail.blocked"
      continue
    }
    if (q.type === "individual" && q.seats > INDIVIDUAL_MAX) {
      slot.reason = "avail.individualMax"
      continue
    }

    // 1. A group booking first tries to join an existing session of the same sport and level.
    if (q.type === "group") {
      const joinable = db.sessions.find(
        (s) =>
          s.baseId === q.baseId &&
          s.sportId === q.sportId &&
          s.level === q.level &&
          s.type === "group" &&
          s.date === q.date &&
          s.start === start &&
          s.status === "scheduled" &&
          (!q.instructorId || s.instructorId === q.instructorId) &&
          s.id !== moving?.sessionId,
      )
      if (joinable) {
        const left = sport.groupMax - seatsTaken(db, joinable.id, q.excludeBookingId)
        const eq = equipmentFree(db, equip.value, q.date, from, to, q.excludeBookingId)
        if (left >= q.seats && eq.ok) {
          Object.assign(slot, { available: true, sessionId: joinable.id, instructorId: joinable.instructorId, seatsLeft: left })
          continue
        }
      }
    }

    // 2. Otherwise a new session needs a free instructor...
    const movingSession = moving?.sessionId ?? undefined
    const candidates = instructorsFor(db, q.baseId, q.sportId).filter(
      (i) => (!q.instructorId || i.id === q.instructorId) && !isDayOff(db, i.id, q.date) && !instructorBusy(db, i.id, q.date, from, to, soleSession(db, movingSession, q.excludeBookingId)),
    )
    if (candidates.length === 0) {
      slot.reason = q.instructorId ? "avail.instructorBusy" : "avail.noInstructor"
      continue
    }
    // ...and the equipment.
    const eq = equipmentFree(db, equip.value, q.date, from, to, q.excludeBookingId)
    if (!eq.ok) {
      slot.reason = eq.error
      continue
    }
    const pick = q.instructorId ? candidates[0] : autoPickInstructor(db, candidates, q.date)
    Object.assign(slot, {
      available: true,
      instructorId: pick?.id ?? null,
      seatsLeft: q.type === "group" ? sport.groupMax : INDIVIDUAL_MAX,
    })
  }
  return out
}

// When a booking is the only one in its session, moving it frees that session's instructor time.
function soleSession(db: Db, sessionId: string | undefined, bookingId: string | undefined): string | undefined {
  if (!sessionId || !bookingId) return undefined
  const others = db.bookings.filter((b) => b.sessionId === sessionId && b.id !== bookingId && b.status === "booked")
  return others.length === 0 ? sessionId : undefined
}

// Free equipment of a pool for a rental window.
export function rentalAvailable(db: Db, uses: EquipUse[], date: string, start: string, durationMin: number): Result<true> {
  const from = toMin(start)
  return equipmentFree(db, uses, date, from, from + durationMin)
}
