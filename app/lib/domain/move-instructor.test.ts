// app/lib/domain/move-instructor.test.ts
// Regression: an instructor may move his OWN lessons. moveBooking compared the staff user id
// (st-ins-iva) with the session's instructor id (ins-iva), so it always answered "forbidden".
import { describe, expect, it } from "vitest"
import { emptyDb } from "@/data/seed"
import { createLessonBooking, moveBooking } from "./bookings"
import { createClient } from "./clients"
import type { Actor } from "./core"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const IVA: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива Стоянова" }

describe("instructor moves a lesson", () => {
  it("own lesson: allowed; a colleague's lesson: forbidden", () => {
    const db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
    const c = createClient(db, { firstName: "Т", lastName: "К", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
    if (!c.ok) throw new Error(c.error)
    const base = { clientId: c.value.id, baseId: "perla" as const, sportId: "surf" as const, level: "beginner" as const, type: "individual" as const, seats: 1, date: "2026-07-16", product: "single" as const, pay: "unpaid" as const }
    const own = createLessonBooking(db, RECEPTION, { ...base, start: "10:00", instructorId: "ins-iva" })
    const other = createLessonBooking(db, RECEPTION, { ...base, start: "10:00", instructorId: "ins-bobi" })
    if (!own.ok || !other.ok) throw new Error("setup")
    expect(moveBooking(db, IVA, own.value.id, { date: "2026-07-16", start: "12:00", instructorId: "ins-iva" }).ok).toBe(true)
    expect(moveBooking(db, IVA, other.value.id, { date: "2026-07-16", start: "13:00" })).toMatchObject({ ok: false, error: "common.forbidden" })
  })
})
