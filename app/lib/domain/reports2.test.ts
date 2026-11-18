// app/lib/domain/reports2.test.ts
// Release-2 reports: totals equal the sums of their parts, the sessions matrix counts the sessions,
// and missing collections (deposits, inventory) are tolerated.
import { describe, expect, it } from "vitest"
import type { Booking, Db, Deposit, InventoryItem, Payment, Session, TabEntry } from "@/types/domain"
import { buildSeed, emptyDb } from "@/data/seed"
import { money } from "./core"
import { activity, buildReport2, equipment, finances, sessionMatrix } from "./reports2"
import type { ReportFilter } from "./reports"

const JULY: ReportFilter = { from: "2026-07-01", to: "2026-07-31", baseId: null }
const sum = (xs: number[]): number => money(xs.reduce((s, x) => s + x, 0))

function session(p: Partial<Session> & { id: string }): Session {
  return { baseId: "perla", sportId: "surf", level: "beginner", type: "individual", date: "2026-07-10", start: "10:00", durationMin: 60, instructorId: "ins-iva", status: "done", note: "", rebookUnlocked: false, ...p }
}
function booking(p: Partial<Booking> & { id: string }): Booking {
  return {
    code: p.id, kind: "lesson", baseId: "perla", sportId: "surf", level: "beginner", sessionId: null, clientId: "c1", participants: [], seats: 1, date: "2026-07-10", start: "10:00",
    durationMin: 60, equipment: [], price: 50, paidBy: "cash", packageId: null, instructorChosen: false, instructorConfirmed: false, insurance: false, status: "completed",
    source: "reception", createdAt: "2026-07-01T10:00:00", createdBy: "st-manager", cancelledAt: null, returnedAt: null, ...p,
  }
}
function pay(p: Partial<Payment> & { id: string; amount: number }): Payment {
  return { clientId: "c1", baseId: "perla", date: "2026-07-10", at: "2026-07-10T10:00:00", method: "cash", channel: null, entryIds: [], by: "st-manager", refunded: false, note: "", ...p }
}
function tab(p: Partial<TabEntry> & { id: string; amount: number }): TabEntry {
  return { clientId: "c1", baseId: "perla", date: "2026-07-10", at: "2026-07-10T10:00:00", source: "lesson", description: "", refId: null, paymentId: null, ...p }
}
function dep(p: Partial<Deposit> & { id: string; amount: number }): Deposit {
  return { bookingId: "r1", clientId: "c1", baseId: "perla", method: "cash", takenAt: "2026-07-10T10:00:00", takenBy: "st-manager", status: "held", settledAt: null, settledBy: null, note: "", ...p }
}

function fixture(): Db {
  const db = emptyDb()
  db.sessions.push(
    session({ id: "s1" }),
    session({ id: "s2", level: "intermediate", type: "group", sportId: "sup" }),
    session({ id: "s3", sportId: "sup", level: "intermediate", type: "group", date: "2026-07-11" }),
    session({ id: "s4", status: "cancelled" }),
    session({ id: "s5", date: "2026-08-02" }),
    session({ id: "s6", baseId: "silistar", level: "advanced" }),
  )
  db.bookings.push(
    booking({ id: "b1", sessionId: "s1", clientId: "c1", date: "2026-06-20" }), // earlier lesson: c1 is not new in July
    booking({ id: "b2", sessionId: "s1", clientId: "c1" }),
    booking({ id: "b3", sessionId: "s2", clientId: "c2", sportId: "sup", seats: 4, participants: [] }), // SUP groupMax 8 → 50 %
    booking({ id: "b4", sessionId: "s3", clientId: "c3", sportId: "sup", seats: 2, status: "no_show" }), // 25 %
    booking({ id: "b5", sessionId: "s6", clientId: "c4", baseId: "silistar", status: "cancelled" }),
    booking({ id: "r1", kind: "rental", sessionId: null, clientId: "c5", sportId: "sup", durationMin: 120, equipment: [{ poolId: "perla-sup", qty: 2 }], status: "completed" }),
    booking({ id: "r2", kind: "rental", sessionId: null, clientId: "c5", sportId: "kayak", durationMin: 60, equipment: [{ poolId: "perla-kayak", qty: 1 }], status: "booked" }),
  )
  db.payments.push(
    pay({ id: "p1", amount: 50 }),
    pay({ id: "p2", amount: 80, method: "online", channel: "card" }),
    pay({ id: "p3", amount: 30, method: "online", channel: "apple_pay" }),
    pay({ id: "p4", amount: 20, method: "credit" }),
    pay({ id: "p5", amount: 99, refunded: true }),
    pay({ id: "p6", amount: 40, date: "2026-08-01" }),
  )
  db.tab.push(
    tab({ id: "t1", amount: 25, clientId: "c2" }),
    tab({ id: "t2", amount: 15, clientId: null, source: "cafe" }),
    tab({ id: "t3", amount: 60, clientId: "c3", paymentId: "p2" }),
    tab({ id: "t4", amount: -100, clientId: "c6", source: "advance" }), // money on account
    tab({ id: "t5", amount: 10, clientId: "c7", date: "2026-08-03" }),
  )
  db.deposits = [
    dep({ id: "d1", amount: 50 }),
    dep({ id: "d2", amount: 50, status: "refunded", settledAt: "2026-07-11T09:00:00" }),
    dep({ id: "d3", amount: 30, status: "retained", settledAt: "2026-07-12T09:00:00" }),
    dep({ id: "d4", amount: 50, baseId: "silistar" }),
  ]
  const item: InventoryItem = { id: "i1", baseId: "perla", poolId: "perla-sup", category: "board", name: "SUP 10'6", size: "10'6", qty: 2, condition: "repair", note: "" }
  db.inventory = [item, { ...item, id: "i2", condition: "good" }, { ...item, id: "i3", baseId: "silistar", qty: 1 }]
  return db
}

describe("reports2 — finances", () => {
  it("received vs outstanding, methods add up", () => {
    const f = finances(fixture(), JULY)
    expect(f.received).toBe(160) // 50 cash + 80 card + 30 Apple Pay; refunded and August excluded
    expect(f.creditUsed).toBe(20)
    expect(sum(f.byMethod.map((m) => m.amount))).toBe(money(f.received + f.creditUsed))
    expect(f.byMethod.find((m) => m.key === "card")!.amount).toBe(80)
    expect(f.outstanding).toBe(40) // 25 + 15 anonymous; advance and August excluded
    expect(f.outstandingClients).toBe(1)
    expect(f.outstandingAnonymous).toBe(15)
    expect(f.onAccount).toBe(100)
    expect(f.onAccountClients).toBe(1)
    expect(f.depositsHeld).toBe(100)
    expect(finances(fixture(), { ...JULY, baseId: "perla" }).depositsHeld).toBe(50)
  })

  it("seed: method totals equal received + credit", () => {
    const f = finances(buildSeed(), JULY)
    expect(sum(f.byMethod.map((m) => m.amount))).toBe(money(f.received + f.creditUsed))
  })
})

describe("reports2 — activity", () => {
  it("sessions matrix counts match the sessions", () => {
    const db = fixture()
    const m = sessionMatrix(db, JULY)
    expect(m.total).toBe(4) // s1, s2, s3, s6 — cancelled and August excluded
    expect(m.rows.find((r) => r.sportId === "sup")!.cells.intermediate).toBe(2)
    expect(sum(m.rows.map((r) => r.total))).toBe(m.total)
    expect(m.colTotals.beginner + m.colTotals.intermediate + m.colTotals.advanced).toBe(m.total)
    expect(sessionMatrix(db, { ...JULY, baseId: "silistar" }).total).toBe(1)
  })

  it("seed: matrix equals the non-cancelled sessions in the period", () => {
    const db = buildSeed()
    const m = sessionMatrix(db, JULY)
    expect(m.total).toBe(db.sessions.filter((s) => s.status !== "cancelled" && s.date >= JULY.from && s.date <= JULY.to).length)
    expect(sum(m.rows.map((r) => r.total))).toBe(m.total)
  })

  it("students, new students, group fill, no-show rate", () => {
    const a = activity(fixture(), JULY)
    expect(a.students).toBe(3) // c1, c2, c3 (c4 cancelled)
    expect(a.newStudents).toBe(2) // c1 started in June
    expect(a.groupSessions).toBe(2)
    expect(a.avgGroupFill).toBe(37.5)
    expect(a.resolvedSeats).toBe(7) // 1 + 4 + 2
    expect(a.noShows).toBe(2)
    expect(a.noShowRate).toBe(28.6)
    expect(sum(a.instructors.map((i) => i.lessons))).toBe(a.matrix.total)
  })
})

describe("reports2 — equipment", () => {
  it("rentals per kind, hours, utilisation, deposits, repair", () => {
    const e = equipment(fixture(), JULY)
    expect(e.rentalCount).toBe(2)
    expect(e.rentalHours).toBe(5) // 2 boards × 2 h + 1 kayak × 1 h
    expect(sum(e.rentals.map((r) => r.hours))).toBe(e.rentalHours)
    expect(sum(e.rentals.map((r) => r.rentals))).toBe(e.rentalCount)
    const sup = e.pools.find((p) => p.poolId === "perla-sup")!
    expect(sup.usedHours).toBe(4)
    expect(sup.capacityHours).toBeGreaterThan(0)
    expect(e.deposits.taken.count).toBe(4)
    expect(e.deposits.refunded.amount).toBe(50)
    expect(e.deposits.retained.amount).toBe(30)
    expect(e.deposits.held.amount).toBe(100)
    expect(e.repair.map((i) => i.id).sort()).toEqual(["i1", "i3"])
    expect(e.repairQty).toBe(3)
  })

  it("tolerates missing collections from other areas", () => {
    const db = fixture() as Omit<Db, "deposits" | "inventory"> & { deposits?: Deposit[]; inventory?: InventoryItem[] }
    delete db.deposits
    delete db.inventory
    const r = buildReport2(db as Db, JULY)
    expect(r.finances.depositsHeld).toBe(0)
    expect(r.equipment.repair).toEqual([])
  })
})
