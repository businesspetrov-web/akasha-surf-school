// app/lib/domain/access.test.ts
// Instructor access toggles are enforced: move, transfer, set levels. Unset = allowed; reception and
// manager are never restricted.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { createLessonBooking, moveBooking, transferSession } from "./bookings"
import { createClient, setLevel } from "./clients"
import type { Actor } from "./core"
import { instructorCan, instructorGate } from "./access"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const IVA: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива Стоянова" }

describe("instructor access", () => {
  let db: Db
  let clientId: string
  let bookingId: string
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
    const c = createClient(db, { firstName: "Т", lastName: "К", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
    if (!c.ok) throw new Error(c.error)
    clientId = c.value.id
    const b = createLessonBooking(db, RECEPTION, {
      clientId, baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", product: "single", pay: "unpaid", start: "10:00", instructorId: "ins-iva",
    })
    if (!b.ok) throw new Error(b.error)
    bookingId = b.value.id
  })

  it("defaults to allowed when the setting is unset", () => {
    delete db.settings.instructorAccess
    expect(instructorCan(db, "canMoveLessons")).toBe(true)
    expect(instructorCan(db, "seesOwnPaidStatus")).toBe(true)
    expect(instructorGate(db, IVA, "canReportOutcome").ok).toBe(true)
  })

  it("canMoveLessons", () => {
    db.settings.instructorAccess = { ...db.settings.instructorAccess!, canMoveLessons: false }
    expect(moveBooking(db, IVA, bookingId, { date: "2026-07-16", start: "12:00", instructorId: "ins-iva" })).toMatchObject({ ok: false, error: "access.instructorDenied" })
    expect(moveBooking(db, RECEPTION, bookingId, { date: "2026-07-16", start: "12:00", instructorId: "ins-iva" }).ok).toBe(true)
    db.settings.instructorAccess.canMoveLessons = true
    expect(moveBooking(db, IVA, bookingId, { date: "2026-07-16", start: "13:00", instructorId: "ins-iva" }).ok).toBe(true)
  })

  it("canTransfer", () => {
    const sessionId = db.bookings.find((b) => b.id === bookingId)!.sessionId!
    db.settings.instructorAccess = { ...db.settings.instructorAccess!, canTransfer: false }
    expect(transferSession(db, IVA, sessionId, "ins-bobi")).toMatchObject({ ok: false, error: "access.instructorDenied" })
    db.settings.instructorAccess.canTransfer = true
    const r = transferSession(db, IVA, sessionId, "ins-bobi")
    expect(r.ok).toBe(true)
  })

  it("canSetLevels", () => {
    db.settings.instructorAccess = { ...db.settings.instructorAccess!, canSetLevels: false }
    expect(setLevel(db, IVA, clientId, "surf", "intermediate")).toMatchObject({ ok: false, error: "access.instructorDenied" })
    expect(setLevel(db, RECEPTION, clientId, "surf", "intermediate").ok).toBe(true)
    db.settings.instructorAccess.canSetLevels = true
    expect(setLevel(db, IVA, clientId, "surf", "advanced").ok).toBe(true)
  })
})
