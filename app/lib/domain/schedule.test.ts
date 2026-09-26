// app/lib/domain/schedule.test.ts
// Day board, instructor load, equipment strip and the dashboard alerts.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { buildSeed, emptyDb } from "@/data/seed"
import { createLessonBooking, createRental } from "./bookings"
import { createClient, signWaiver } from "./clients"
import type { Actor } from "./core"
import {
  canWorkSession,
  dayBoard,
  equipmentAt,
  expiringPackages,
  freeInstructorHours,
  instructorFreeMinutes,
  oldDebtors,
  overdueUmbrellas,
  paidState,
  pendingConfirmations,
  remindersDue,
  rentalAlerts,
  seesMoney,
  seesPaidOf,
  sendReminders,
  transferCandidates,
  utilisationAt,
} from "./schedule"
import { addTabEntry } from "./tab"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }

function fresh(): { db: Db; clientId: string; client: Actor } {
  const db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  const c = createClient(db, { firstName: "Тест", lastName: "Клиент", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  const client: Actor = { role: "client", id: c.value.id, name: "Тест" }
  signWaiver(db, client, c.value.id, "bg")
  return { db, clientId: c.value.id, client }
}

function lesson(db: Db, clientId: string, over: Partial<Parameters<typeof createLessonBooking>[2]> = {}) {
  const r = createLessonBooking(db, RECEPTION, {
    clientId,
    baseId: "perla",
    sportId: "surf",
    level: "beginner",
    type: "individual",
    seats: 1,
    date: "2026-07-15",
    start: "11:00",
    product: "single",
    instructorId: null,
    pay: "unpaid",
    ...over,
  })
  if (!r.ok) throw new Error(r.error)
  return r.value
}

describe("visibility", () => {
  it("instructors never see money, and paid status only on their own lessons", () => {
    expect(seesMoney("instructor")).toBe(false)
    expect(seesMoney("reception")).toBe(true)
    expect(seesPaidOf("instructor", "ins-iva", { instructorId: "ins-iva" })).toBe(true)
    expect(seesPaidOf("instructor", "ins-iva", { instructorId: "ins-bobi" })).toBe(false)
    expect(canWorkSession("instructor", "ins-iva", { instructorId: "ins-bobi" })).toBe(false)
    expect(canWorkSession("manager", null, { instructorId: "ins-bobi" })).toBe(true)
  })
})

describe("day board", () => {
  let db: Db, clientId: string
  beforeEach(() => ({ db, clientId } = fresh()))

  it("one column per instructor of the base, sessions placed by their start", () => {
    const b = lesson(db, clientId, { instructorId: "ins-iva", start: "12:00" })
    const board = dayBoard(db, "perla", "2026-07-15")
    expect(board.hours[0]).toBe("09:00")
    expect(board.hours.at(-1)).toBe("18:00")
    const iva = board.columns.find((c) => c.instructor.id === "ins-iva")!
    expect(iva.sessions).toHaveLength(1)
    expect(iva.sessions[0]!.offsetMin).toBe(180)
    expect(iva.sessions[0]!.pendingConfirm).toBe(false) // reception booked it → confirmed
    expect(iva.sessions[0]!.paid).toBe("unpaid")
    expect(board.columns.some((c) => c.instructor.id === "ins-kaloyan")).toBe(false)
    expect(b.sessionId).toBe(iva.sessions[0]!.session.id)
  })

  it("paid state of a session", () => {
    const a = lesson(db, clientId, { type: "group", seats: 1 })
    const b = lesson(db, clientId, { type: "group", seats: 1, pay: "cash" })
    expect(a.sessionId).toBe(b.sessionId)
    expect(paidState([a, b])).toBe("partial")
    expect(paidState([b])).toBe("paid")
    expect(paidState([])).toBe("none")
  })

  it("free instructor time and transfer candidates", () => {
    const b = lesson(db, clientId, { instructorId: "ins-iva", start: "10:00" })
    expect(instructorFreeMinutes(db, "ins-iva", "2026-07-15", 540, 1140)).toBe(540)
    // 6 Perla instructors (Nina works both bases) × 10h, minus Iva's hour
    expect(freeInstructorHours(db, "perla", "2026-07-15")).toBe(59)
    const cands = transferCandidates(db, b.sessionId!).map((i) => i.id)
    expect(cands).toContain("ins-bobi")
    expect(cands).not.toContain("ins-iva")
    expect(cands).not.toContain("ins-desi") // does not teach surf
    lesson(db, clientId, { instructorId: "ins-bobi", start: "10:00" })
    expect(transferCandidates(db, b.sessionId!).map((i) => i.id)).not.toContain("ins-bobi")
  })

  it("equipment strip counts lessons and rentals of the hour", () => {
    lesson(db, clientId, { start: "10:00", seats: 2 })
    createRental(db, RECEPTION, { clientId, baseId: "perla", sportId: "surf", level: "beginner", qty: 3, date: "2026-07-15", start: "10:00", mode: "hours", hours: 1, insurance: false, pay: "cash" })
    const beg = equipmentAt(db, "perla", "2026-07-15", "10:00").find((u) => u.pool.id === "perla-surf-beg")!
    expect(beg.used).toBe(5)
    expect(beg.free).toBe(5)
    expect(utilisationAt(db, "perla", "2026-07-15", "10:30")).toBeGreaterThan(0)
  })
})

describe("dashboard alerts", () => {
  let db: Db, clientId: string, client: Actor
  beforeEach(() => ({ db, clientId, client } = fresh()))

  it("chosen instructor awaiting confirmation", () => {
    createLessonBooking(db, client, { clientId, baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", start: "10:00", product: "single", instructorId: "ins-iva", pay: "online" })
    expect(pendingConfirmations(db, "perla")).toHaveLength(1)
    expect(pendingConfirmations(db, "silistar")).toHaveLength(0)
  })

  it("fixed rentals ending within 5 minutes or overdue", () => {
    const r = createRental(db, RECEPTION, { clientId, baseId: "perla", sportId: "sup", level: "beginner", qty: 1, date: "2026-07-15", start: "09:00", mode: "hours", hours: 1, insurance: false, pay: "cash" })
    if (!r.ok) throw new Error(r.error)
    expect(rentalAlerts(db, "perla")).toHaveLength(0) // 30 min left
    db.settings.demoNow = "2026-07-15T09:56"
    expect(rentalAlerts(db, "perla")[0]!.minutesLeft).toBe(4)
    db.settings.demoNow = "2026-07-15T10:10"
    expect(rentalAlerts(db, "perla")[0]!.minutesLeft).toBe(-10)
  })

  it("umbrella reservations past their hold", () => {
    db.umbrellaReservations.push({ id: "u1", spotId: "sp-2", date: "2026-07-15", clientId: null, name: "X", phone: "", arriveBy: "08:00", extendedUntil: null, status: "reserved", source: "phone", paid: false })
    db.umbrellaReservations.push({ id: "u2", spotId: "sp-3", date: "2026-07-15", clientId: null, name: "Y", phone: "", arriveBy: "09:00", extendedUntil: null, status: "reserved", source: "phone", paid: false })
    const list = overdueUmbrellas(db, "perla")
    expect(list.map((x) => x.reservation.id)).toEqual(["u1"])
    expect(list[0]!.releaseAt).toBe("09:00")
  })

  it("old debt and expiring packages", () => {
    addTabEntry(db, { clientId, baseId: "perla", source: "cafe", description: "x", amount: 12, date: "2026-07-13" })
    addTabEntry(db, { clientId, baseId: "perla", source: "cafe", description: "today", amount: 5 })
    expect(oldDebtors(db, "perla")).toEqual([expect.objectContaining({ oldDue: 12 })])
    expect(oldDebtors(db, "silistar")).toHaveLength(0)
    lesson(db, clientId, { product: "pack4", date: "2026-07-13", start: "10:00" }) // valid until 17.07
    expect(expiringPackages(db, 2)).toHaveLength(1)
    expect(expiringPackages(db, 1)).toHaveLength(0)
  })

  it("reminders 24h and 2h before a lesson, sent once", () => {
    const b = lesson(db, clientId, { start: "11:00" }) // today 11:00 → 2h reminder at 09:00 (overdue)
    const due = remindersDue(db, "perla", 180)
    expect(due.map((r) => r.kind)).toEqual(["2h"])
    expect(due[0]!.sendAt).toBe("2026-07-15T09:00")
    const t = lesson(db, clientId, { date: "2026-07-16", start: "10:00" }) // 24h reminder at 15.07 10:00
    expect(remindersDue(db, "perla", 60).some((r) => r.booking.id === t.id && r.kind === "24h")).toBe(true)
    expect(sendReminders(db, RECEPTION, "perla")).toMatchObject({ ok: true, value: 1 })
    expect(remindersDue(db, "perla", 0).some((r) => r.booking.id === b.id)).toBe(false)
  })

  it("works on the full demo seed without throwing", () => {
    const seed = buildSeed()
    expect(dayBoard(seed, "perla", "2026-07-15").columns.length).toBeGreaterThan(3)
    expect(Array.isArray(remindersDue(seed, "perla"))).toBe(true)
    expect(overdueUmbrellas(seed, "perla").length).toBeGreaterThan(0) // spot 11, arrive by 08:30
  })
})
