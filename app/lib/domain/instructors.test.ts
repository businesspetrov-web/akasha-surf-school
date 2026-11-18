// app/lib/domain/instructors.test.ts
// Days off (with lesson conflicts), commission rates, today's status and the monthly commission.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import { createClient, signWaiver } from "./clients"
import { cancelBooking, createLessonBooking } from "./bookings"
import { findSlots } from "./availability"
import { commissionFor, DEFAULT_COMMISSION, instructorStatus, saveMonth, seedInstructors, setCommission, setDaysOff, toggleDayOff } from "./instructors"

const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }

let db: Db
let clientId: string

function lesson(over: Partial<Parameters<typeof createLessonBooking>[2]> = {}) {
  const r = createLessonBooking(db, RECEPTION, {
    clientId,
    baseId: "perla",
    sportId: "windsurf",
    level: "beginner",
    type: "individual",
    seats: 1,
    date: "2026-07-17",
    start: "10:00",
    product: "single",
    instructorId: "ins-martin",
    pay: "cash",
    ...over,
  })
  if (!r.ok) throw new Error(r.error)
  return r.value
}

beforeEach(() => {
  db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  const c = createClient(db, { firstName: "Тест", lastName: "Клиент", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  clientId = c.value.id
  signWaiver(db, { role: "client", id: clientId, name: "Т" }, clientId, "bg")
})

describe("days off", () => {
  it("manager only, valid dates, and a day off blocks the instructor in findSlots", () => {
    expect(setDaysOff(db, RECEPTION, "ins-martin", ["2026-07-18"])).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setDaysOff(db, MANAGER, "ins-x", [])).toMatchObject({ ok: false, error: "session.noSuchInstructor" })
    expect(setDaysOff(db, MANAGER, "ins-martin", ["18.07.2026"])).toMatchObject({ ok: false, error: "ins.dateInvalid" })
    expect(setDaysOff(db, MANAGER, "ins-martin", ["2026-07-18", "2026-07-18"])).toEqual({ ok: true, value: ["2026-07-18"] })
    const [slot] = findSlots(db, { baseId: "perla", sportId: "windsurf", level: "beginner", type: "individual", seats: 1, date: "2026-07-18", start: "10:00", instructorId: "ins-martin", staff: true })
    expect(slot?.available).toBe(false)
  })

  it("refuses a day off with scheduled lessons and reports how many", () => {
    lesson()
    lesson({ start: "12:00" })
    expect(setDaysOff(db, MANAGER, "ins-martin", ["2026-07-17"])).toMatchObject({ ok: false, error: "ins.dayOffConflict", params: { count: 2, date: "2026-07-17" } })
    // an already existing day off is kept even if it would conflict now
    db.instructors.find((i) => i.id === "ins-martin")!.daysOff = ["2026-07-17"]
    expect(setDaysOff(db, MANAGER, "ins-martin", ["2026-07-17", "2026-07-19"]).ok).toBe(true)
  })

  it("toggles a single date", () => {
    expect(toggleDayOff(db, MANAGER, "ins-iva", "2026-07-20")).toEqual({ ok: true, value: ["2026-07-20"] })
    expect(toggleDayOff(db, MANAGER, "ins-iva", "2026-07-20")).toEqual({ ok: true, value: [] })
  })
})

describe("commission", () => {
  it("validates 0–100 and defaults to 30 / 25", () => {
    expect(setCommission(db, RECEPTION, "ins-iva", { individual: 30, group: 20 }).ok).toBe(false)
    expect(setCommission(db, MANAGER, "ins-iva", { individual: 101, group: 20 })).toMatchObject({ ok: false, error: "ins.commissionRange" })
    expect(setCommission(db, MANAGER, "ins-iva", { individual: -1, group: 20 })).toMatchObject({ ok: false, error: "ins.commissionRange" })
    expect(commissionFor(db, "ins-martin", "2026-07").byType.individual.pct).toBe(DEFAULT_COMMISSION.individual)
    expect(setCommission(db, MANAGER, "ins-martin", { individual: 40, group: 20 }).ok).toBe(true)
    expect(commissionFor(db, "ins-martin", "2026-07").byType.individual.pct).toBe(40)
  })

  it("estimates revenue and commission by lesson type; cancelled bookings do not count", () => {
    setCommission(db, MANAGER, "ins-martin", { individual: 40, group: 20 })
    const a = lesson()
    const b = lesson({ start: "12:00" })
    const g = lesson({ start: "14:00", type: "group", seats: 2 })
    cancelBooking(db, MANAGER, b.id)
    const est = commissionFor(db, "ins-martin", "2026-07")
    expect(est.byType.individual).toMatchObject({ lessons: 1, hours: 1, participants: 1, revenue: a.price, amount: Math.round(a.price * 40) / 100 })
    expect(est.byType.group).toMatchObject({ lessons: 1, participants: 2, revenue: g.price })
    expect(est.revenue).toBe(a.price + g.price)
    expect(commissionFor(db, "ins-martin", "2026-08").lessons).toBe(0)
  })

  it("values package lessons at package price / hours", () => {
    const first = lesson({ product: "pack4" })
    const pkg = db.packages.find((p) => p.id === first.packageId)!
    lesson({ start: "12:00", packageId: pkg.id, product: "single" })
    const est = commissionFor(db, "ins-martin", "2026-07")
    expect(est.revenue).toBeCloseTo((pkg.price / pkg.hours) * 2, 2)
  })

  it("saves one close per instructor per month, replacing on re-save", () => {
    lesson()
    expect(saveMonth(db, RECEPTION, "ins-martin", "2026-07").ok).toBe(false)
    expect(saveMonth(db, MANAGER, "ins-martin", "2026-13")).toMatchObject({ ok: false, error: "ins.monthInvalid" })
    expect(saveMonth(db, MANAGER, "ins-martin", "2026-08")).toMatchObject({ ok: false, error: "ins.monthFuture" })
    const c1 = saveMonth(db, MANAGER, "ins-martin", "2026-07")
    expect(c1.ok && c1.value.lessons).toBe(1)
    lesson({ start: "12:00" })
    const c2 = saveMonth(db, MANAGER, "ins-martin", "2026-07")
    expect(c2.ok && c2.value.lessons).toBe(2)
    expect(db.commissionCloses.filter((c) => c.instructorId === "ins-martin")).toHaveLength(1)
  })
})

describe("status", () => {
  it("working / free-today / off / inactive with today's lessons and hours", () => {
    db.settings.demoNow = "2026-07-17T10:15"
    lesson()
    expect(instructorStatus(db, "ins-martin")).toMatchObject({ status: "working", lessons: 1, hours: 1 })
    expect(instructorStatus(db, "ins-martin").current).not.toBeNull()
    expect(instructorStatus(db, "ins-iva").status).toBe("free-today")
    db.instructors.find((i) => i.id === "ins-iva")!.daysOff = ["2026-07-17"]
    expect(instructorStatus(db, "ins-iva").status).toBe("off")
    db.instructors.find((i) => i.id === "ins-bobi")!.active = false
    expect(instructorStatus(db, "ins-bobi").status).toBe("inactive")
  })
})

describe("seed", () => {
  it("adds days off without conflicts, rates and a saved June", () => {
    lesson({ date: "2026-07-16" })
    seedInstructors(db)
    const martin = db.instructors.find((i) => i.id === "ins-martin")!
    expect(martin.daysOff).toHaveLength(2)
    expect(martin.daysOff).not.toContain("2026-07-16")
    expect(db.commissionCloses.some((c) => c.month === "2026-06")).toBe(true)
  })
})
