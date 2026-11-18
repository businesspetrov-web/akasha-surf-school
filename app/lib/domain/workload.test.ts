// app/lib/domain/workload.test.ts
import { beforeEach, describe, expect, it } from "vitest"
import type { Booking, Db, Session } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { addMonths, daySummary, instructorWorkload, layoutLanes, monthGrid, periodRange, shiftPeriod, weekGrid, weekStart } from "./workload"

let n = 0
function session(db: Db, p: Partial<Session> & Pick<Session, "date" | "start" | "instructorId">): Session {
  const s: Session = { id: `s-${++n}`, baseId: "perla", sportId: "surf", level: "beginner", type: "group", durationMin: 60, status: "scheduled", note: "", rebookUnlocked: false, ...p }
  db.sessions.push(s)
  return s
}
function booking(db: Db, s: Session, seats: number, status: Booking["status"] = "booked"): void {
  db.bookings.push({ id: `b-${++n}`, code: `AK-${n}`, kind: "lesson", baseId: s.baseId, sportId: s.sportId, level: s.level, sessionId: s.id, clientId: "c", participants: [], seats, date: s.date, start: s.start, durationMin: s.durationMin, equipment: [], price: 0, paidBy: "online", packageId: null, instructorChosen: false, instructorConfirmed: false, insurance: false, status, source: "online", createdAt: "", createdBy: "", cancelledAt: null, returnedAt: null })
}

describe("periods", () => {
  it("week runs Monday–Sunday, month covers the calendar month", () => {
    expect(weekStart("2026-07-15")).toBe("2026-07-13") // Wed → Mon
    expect(weekStart("2026-07-19")).toBe("2026-07-13") // Sun → previous Mon
    expect(periodRange("week", "2026-07-15")).toEqual({ from: "2026-07-13", to: "2026-07-19" })
    expect(periodRange("month", "2026-07-15")).toEqual({ from: "2026-07-01", to: "2026-07-31" })
    expect(periodRange("day", "2026-07-15")).toEqual({ from: "2026-07-15", to: "2026-07-15" })
  })

  it("month arrows clamp the day; week arrows move 7 days", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28")
    expect(shiftPeriod("month", "2026-07-15", -1)).toBe("2026-06-15")
    expect(shiftPeriod("week", "2026-07-15", 1)).toBe("2026-07-22")
    expect(shiftPeriod("day", "2026-07-31", 1)).toBe("2026-08-01")
  })
})

describe("instructor workload", () => {
  let db: Db
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
  })

  it("counts a 90-minute lesson as 1.5 hours and sums the participants (no-shows excluded)", () => {
    const a = session(db, { date: "2026-07-15", start: "10:00", instructorId: "ins-iva", durationMin: 90 })
    session(db, { date: "2026-07-15", start: "12:00", instructorId: "ins-iva", durationMin: 60 })
    session(db, { date: "2026-07-15", start: "14:00", instructorId: "ins-iva", status: "cancelled" })
    booking(db, a, 3)
    booking(db, a, 1, "no_show")
    booking(db, a, 2, "cancelled")
    const iva = instructorWorkload(db, "perla", "2026-07-15", "2026-07-15").find((w) => w.instructor.id === "ins-iva")!
    expect(iva).toMatchObject({ lessons: 2, minutes: 150, hours: 2.5, participants: 3, availableHours: 10 })
    expect(iva.pct).toBe(25)
  })

  it("days off reduce the available hours", () => {
    db.instructors.find((i) => i.id === "ins-iva")!.daysOff = ["2026-07-14", "2026-07-16", "2026-08-01"]
    const w = instructorWorkload(db, "perla", "2026-07-13", "2026-07-19").find((x) => x.instructor.id === "ins-iva")!
    expect(w).toMatchObject({ daysInPeriod: 7, daysOff: 2, workingDays: 5, availableHours: 50 })
  })

  it("flags overload above 85% of the available hours", () => {
    for (let h = 9; h < 18; h++) session(db, { date: "2026-07-15", start: `${String(h).padStart(2, "0")}:00`, instructorId: "ins-martin" })
    const w = instructorWorkload(db, "perla", "2026-07-15", "2026-07-15")
    const martin = w.find((x) => x.instructor.id === "ins-martin")!
    expect(martin.pct).toBe(90)
    expect(martin.overload).toBe(true)
    expect(w[0]!.instructor.id).toBe("ins-martin") // busiest first
    expect(w.find((x) => x.instructor.id === "ins-iva")!.overload).toBe(false)
  })

  it("only counts sessions of the base and the period", () => {
    session(db, { date: "2026-07-15", start: "10:00", instructorId: "ins-nina", baseId: "silistar" })
    session(db, { date: "2026-07-20", start: "10:00", instructorId: "ins-nina" })
    session(db, { date: "2026-07-15", start: "10:00", instructorId: "ins-nina" })
    const nina = instructorWorkload(db, "perla", "2026-07-13", "2026-07-19").find((x) => x.instructor.id === "ins-nina")!
    expect(nina.lessons).toBe(1)
  })
})

describe("day summary, month and week grids", () => {
  let db: Db
  beforeEach(() => {
    db = emptyDb()
  })

  it("utilisation compares busy minutes with the capacity of instructors working that day", () => {
    const perla = db.instructors.filter((i) => i.active && i.baseIds.includes("perla"))
    perla[0]!.daysOff = ["2026-07-15"]
    const s = session(db, { date: "2026-07-15", start: "10:00", instructorId: perla[1]!.id, durationMin: 120 })
    booking(db, s, 4)
    db.blocks.push({ id: "blk", baseId: "perla", date: "2026-07-15", start: "09:00", end: "11:00", kind: "camp", sports: [], equipment: [], reason: "", createdBy: "" })
    const d = daySummary(db, "perla", "2026-07-15")
    expect(d.capacityMin).toBe((perla.length - 1) * 600)
    expect(d).toMatchObject({ lessons: 1, participants: 4, busyMin: 120, hasCamp: true, hasBlock: false })
    expect(d.offInstructors.map((i) => i.id)).toEqual([perla[0]!.id])
    expect(d.utilisation).toBe(Math.round((120 / d.capacityMin) * 100))
  })

  it("the month grid is whole Monday–Sunday weeks", () => {
    const weeks = monthGrid(db, "perla", "2026-07-15")
    expect(weeks.every((w) => w.length === 7)).toBe(true)
    expect(weeks[0]![0]!.date).toBe("2026-06-29")
    expect(weeks.flat().filter((c) => c.inMonth)).toHaveLength(31)
  })

  it("the week grid has 7 days and filters by instructor", () => {
    session(db, { date: "2026-07-15", start: "10:00", instructorId: "ins-iva" })
    session(db, { date: "2026-07-15", start: "10:00", instructorId: "ins-martin" })
    const all = weekGrid(db, "perla", "2026-07-15")
    expect(all.map((d) => d.date)).toEqual(["2026-07-13", "2026-07-14", "2026-07-15", "2026-07-16", "2026-07-17", "2026-07-18", "2026-07-19"])
    expect(all[2]!.sessions).toHaveLength(2)
    expect(weekGrid(db, "perla", "2026-07-15", ["ins-iva"])[2]!.sessions).toHaveLength(1)
  })

  it("overlapping sessions get side-by-side lanes", () => {
    const lanes = layoutLanes([
      { id: "a", start: "10:00", durationMin: 90 },
      { id: "b", start: "10:30", durationMin: 60 },
      { id: "c", start: "12:00", durationMin: 60 },
    ])
    expect(lanes.a).toEqual({ lane: 0, lanes: 2 })
    expect(lanes.b).toEqual({ lane: 1, lanes: 2 })
    expect(lanes.c).toEqual({ lane: 0, lanes: 1 })
  })
})
