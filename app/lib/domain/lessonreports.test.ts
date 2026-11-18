// app/lib/domain/lessonreports.test.ts
// Lesson outcome reports: who may report, one report per session, the prorated final amount
// (90 min €60 → 60 min €40), unpaid vs prepaid vs package bookings, levels and notifications.
import { beforeEach, describe, expect, it } from "vitest"
import type { Booking, Db } from "@/types/domain"
import { buildSeed, emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import { createLessonBooking } from "./bookings"
import { createClient, signWaiver } from "./clients"
import { creditAvailable } from "./credits"
import { balanceOf } from "./tab"
import { confirmReport, proposeFinals, proposedFinal, reportOutcome, seedLessonReports, sessionsToReport } from "./lessonreports"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const IVA: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }
const KALOYAN: Actor = { role: "instructor", id: "st-ins-kaloyan", name: "Калоян" }

function setup(pay: "online" | "unpaid" | "cash", sportId: "yoga" | "surf" = "yoga"): { db: Db; clientId: string; booking: Booking } {
  const db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  const c = createClient(db, { firstName: "Тест", lastName: "Клиент", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  signWaiver(db, { role: "client", id: c.value.id, name: "Тест" }, c.value.id, "bg")
  const res = createLessonBooking(db, RECEPTION, {
    clientId: c.value.id,
    baseId: "perla",
    sportId,
    level: "beginner",
    type: sportId === "yoga" ? "group" : "individual",
    seats: 1,
    date: "2026-07-17",
    start: "10:00",
    product: "single",
    instructorId: "ins-iva",
    pay,
  })
  if (!res.ok) throw new Error(res.error)
  return { db, clientId: c.value.id, booking: res.value }
}

// Make the booking cost exactly `price` (the SchedulAI example uses €60).
function setPrice(db: Db, b: Booking, price: number): void {
  b.price = price
  const line = db.tab.find((e) => e.refId === b.id && e.source === "lesson")!
  line.amount = price
  const pay = db.payments.find((p) => p.entryIds.includes(line.id))
  if (pay) pay.amount = price
}

const after = (db: Db) => (db.settings.demoNow = "2026-07-17T12:00")
const input = { actualMin: 60, taught: "Дишане и баланс", topics: ["balance"], levelSuggestions: [] }

describe("lesson reports", () => {
  it("prorates to €0.50: 90 min €60 → 60 min €40", () => {
    expect(proposedFinal(60, 60, 90)).toBe(40)
    expect(proposedFinal(45, 50, 60)).toBe(37.5)
    expect(proposedFinal(45, 40, 60)).toBe(30)
    expect(proposedFinal(60, 90, 90)).toBe(60)
    expect(proposedFinal(60, 120, 90)).toBe(60)
  })

  it("permissions: own instructor, reception, manager; not another instructor, not a client; access toggle", () => {
    const { db, booking } = setup("unpaid")
    after(db)
    const sid = booking.sessionId!
    expect(reportOutcome(db, KALOYAN, sid, input)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(reportOutcome(db, { role: "client", id: booking.clientId, name: "x" }, sid, input)).toMatchObject({ ok: false, error: "common.forbidden" })
    db.settings.instructorAccess = { canMoveLessons: true, canTransfer: true, canSetLevels: true, seesOwnPaidStatus: true, canReportOutcome: false }
    expect(reportOutcome(db, IVA, sid, input)).toMatchObject({ ok: false, error: "access.instructorDenied" })
    expect(reportOutcome(db, RECEPTION, sid, input).ok).toBe(true)
    db.settings.instructorAccess.canReportOutcome = true
    expect(reportOutcome(db, IVA, sid, input).ok).toBe(true)
    expect(reportOutcome(db, MANAGER, sid, input).ok).toBe(true)
  })

  it("only after the session started; validates minutes and content; one report per session, editable until confirmed", () => {
    const { db, booking } = setup("unpaid")
    const sid = booking.sessionId!
    expect(reportOutcome(db, IVA, sid, input)).toMatchObject({ ok: false, error: "lr.notStarted" })
    after(db)
    expect(reportOutcome(db, IVA, sid, { ...input, actualMin: 0 })).toMatchObject({ ok: false, error: "lr.actualInvalid" })
    expect(reportOutcome(db, IVA, sid, { ...input, actualMin: 200 })).toMatchObject({ ok: false, error: "lr.actualInvalid" })
    expect(reportOutcome(db, IVA, sid, { ...input, taught: " ", topics: [] })).toMatchObject({ ok: false, error: "lr.contentRequired" })
    expect(reportOutcome(db, IVA, sid, { ...input, levelSuggestions: [{ clientId: "nobody", level: "advanced" }] })).toMatchObject({ ok: false, error: "lr.notParticipant" })
    const a = reportOutcome(db, IVA, sid, input)
    const b = reportOutcome(db, IVA, sid, { ...input, actualMin: 75 })
    expect(a.ok && b.ok && a.value.id === b.value.id).toBe(true)
    expect(db.lessonReports).toHaveLength(1)
    expect(db.lessonReports[0]!.actualMin).toBe(75)
    expect(confirmReport(db, RECEPTION, db.lessonReports[0]!.id, []).ok).toBe(true)
    expect(reportOutcome(db, IVA, sid, input)).toMatchObject({ ok: false, error: "lr.alreadyConfirmed" })
    expect(confirmReport(db, RECEPTION, db.lessonReports[0]!.id, [])).toMatchObject({ ok: false, error: "lr.alreadyConfirmed" })
  })

  it("sessionsToReport lists own started sessions without a report", () => {
    const { db, booking } = setup("unpaid")
    expect(sessionsToReport(db, "ins-iva")).toHaveLength(0)
    after(db)
    expect(sessionsToReport(db, "ins-iva").map((s) => s.id)).toEqual([booking.sessionId])
    expect(sessionsToReport(db, "ins-kaloyan")).toHaveLength(0)
    reportOutcome(db, IVA, booking.sessionId!, input)
    expect(sessionsToReport(db, "ins-iva")).toHaveLength(0)
  })

  it("unpaid 90 → 60: the charge drops to €40 with a negative lesson line; session done, booking completed", () => {
    const { db, clientId, booking } = setup("unpaid")
    setPrice(db, booking, 60)
    after(db)
    const r = reportOutcome(db, IVA, booking.sessionId!, input)
    if (!r.ok) throw new Error(r.error)
    expect(confirmReport(db, IVA, r.value.id, [])).toMatchObject({ ok: false, error: "common.forbidden" })
    const [p] = proposeFinals(db, r.value.id)
    expect(p).toMatchObject({ original: 60, proposed: 40, mode: "unpaid" })
    const c = confirmReport(db, RECEPTION, r.value.id, [{ bookingId: booking.id, final: p!.proposed }])
    if (!c.ok) throw new Error(c.error)
    expect(c.value.adjustments).toEqual([{ bookingId: booking.id, original: 60, final: 40 }])
    expect(balanceOf(db, clientId).due).toBe(40)
    expect(db.tab.some((e) => e.refId === booking.id && e.amount === -20 && e.source === "lesson" && e.description.startsWith("Корекция след урок"))).toBe(true)
    expect(creditAvailable(db, clientId)).toBe(0)
    expect(db.sessions.find((s) => s.id === booking.sessionId)!.status).toBe("done")
    expect(booking.status).toBe("completed")
    expect(db.notifications.some((n) => n.subject === "email.lessonReport" && n.to === clientId)).toBe(true)
  })

  it("prepaid online: the difference comes back as credit, the tab is untouched", () => {
    const { db, clientId, booking } = setup("online")
    setPrice(db, booking, 60)
    after(db)
    const r = reportOutcome(db, IVA, booking.sessionId!, input)
    if (!r.ok) throw new Error(r.error)
    expect(proposeFinals(db, r.value.id)[0]!.mode).toBe("paid")
    const c = confirmReport(db, MANAGER, r.value.id, [{ bookingId: booking.id, final: 40 }])
    expect(c.ok).toBe(true)
    expect(creditAvailable(db, clientId)).toBe(20)
    expect(balanceOf(db, clientId).due).toBe(0)
  })

  it("admin override: any final between 0 and the original; outside is refused", () => {
    const { db, clientId, booking } = setup("unpaid")
    setPrice(db, booking, 60)
    after(db)
    const r = reportOutcome(db, IVA, booking.sessionId!, input)
    if (!r.ok) throw new Error(r.error)
    expect(confirmReport(db, RECEPTION, r.value.id, [{ bookingId: booking.id, final: 61 }])).toMatchObject({ ok: false, error: "lr.finalInvalid" })
    expect(confirmReport(db, RECEPTION, r.value.id, [{ bookingId: booking.id, final: -1 }])).toMatchObject({ ok: false, error: "lr.finalInvalid" })
    expect(confirmReport(db, RECEPTION, r.value.id, [{ bookingId: "bk-x", final: 1 }])).toMatchObject({ ok: false, error: "lr.bookingNotInSession" })
    expect(confirmReport(db, RECEPTION, r.value.id, [{ bookingId: booking.id, final: 60 }]).ok).toBe(true)
    expect(balanceOf(db, clientId).due).toBe(60)
  })

  it("package bookings: no money change", () => {
    const { db, clientId, booking } = setup("unpaid")
    booking.packageId = "pkg-x"
    booking.paidBy = "package"
    after(db)
    const before = balanceOf(db, clientId).due
    const r = reportOutcome(db, IVA, booking.sessionId!, input)
    if (!r.ok) throw new Error(r.error)
    expect(proposeFinals(db, r.value.id)[0]!.mode).toBe("package")
    const c = confirmReport(db, RECEPTION, r.value.id, [{ bookingId: booking.id, final: 0 }])
    if (!c.ok) throw new Error(c.error)
    expect(c.value.adjustments[0]!.final).toBe(c.value.adjustments[0]!.original)
    expect(balanceOf(db, clientId).due).toBe(before)
    expect(creditAvailable(db, clientId)).toBe(0)
  })

  it("accepted level suggestions are applied on confirm; rejected ones are not", () => {
    const { db, clientId, booking } = setup("unpaid")
    after(db)
    const r = reportOutcome(db, IVA, booking.sessionId!, { ...input, actualMin: 90, levelSuggestions: [{ clientId, level: "intermediate" }] })
    if (!r.ok) throw new Error(r.error)
    confirmReport(db, RECEPTION, r.value.id, [], { acceptLevels: [] })
    expect(db.clients.find((c) => c.id === clientId)!.levels.yoga).toBeUndefined()

    const s2 = setup("unpaid")
    after(s2.db)
    const r2 = reportOutcome(s2.db, IVA, s2.booking.sessionId!, { ...input, levelSuggestions: [{ clientId: s2.clientId, level: "intermediate" }] })
    if (!r2.ok) throw new Error(r2.error)
    confirmReport(s2.db, RECEPTION, r2.value.id, [])
    expect(s2.db.clients.find((c) => c.id === s2.clientId)!.levels.yoga).toBe("intermediate")
  })
})

describe("seedLessonReports", () => {
  let db: Db
  beforeEach(() => {
    db = buildSeed()
    seedLessonReports(db)
  })
  it("adds reported and confirmed reports, incl. a 90 → 60 lesson, without moving the clock", () => {
    expect(db.settings.demoNow).toBe("2026-07-15T09:30")
    expect(db.lessonReports.some((r) => r.status === "reported")).toBe(true)
    expect(db.lessonReports.some((r) => r.status === "confirmed")).toBe(true)
    expect(db.lessonReports.some((r) => r.status === "reported" && r.actualMin === 60 && db.sessions.find((s) => s.id === r.sessionId)!.durationMin === 90)).toBe(true)
  })
})
