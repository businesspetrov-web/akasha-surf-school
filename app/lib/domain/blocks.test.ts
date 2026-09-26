// app/lib/domain/blocks.test.ts
// Blocking time: who may, what it blocks, and which bookings reception must handle by hand.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { findSlots } from "./availability"
import { createLessonBooking, createRental } from "./bookings"
import { createClient } from "./clients"
import type { Actor } from "./core"
import { affectedByBlock, createBlock, removeBlock } from "./blocks"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const RECEPTION_SIL: Actor = { role: "reception", id: "st-rec-silistar", name: "Петър" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const INSTRUCTOR: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }

describe("slot blocks", () => {
  let db: Db, clientId: string
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
    const c = createClient(db, { firstName: "Т", lastName: "К", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
    if (!c.ok) throw new Error(c.error)
    clientId = c.value.id
  })

  const input = { baseId: "perla" as const, date: "2026-07-16", start: "14:00", end: "16:00", sports: [], reason: "Силен вятър" }

  it("only reception at its base and the manager", () => {
    expect(createBlock(db, INSTRUCTOR, input)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(createBlock(db, RECEPTION_SIL, input)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(createBlock(db, RECEPTION, input).ok).toBe(true)
    expect(createBlock(db, MANAGER, { ...input, baseId: "silistar" }).ok).toBe(true)
  })

  it("needs a reason and a valid window inside opening hours", () => {
    expect(createBlock(db, RECEPTION, { ...input, reason: " " })).toMatchObject({ ok: false, error: "block.reasonRequired" })
    expect(createBlock(db, RECEPTION, { ...input, start: "16:00", end: "14:00" })).toMatchObject({ ok: false, error: "block.badTime" })
    expect(createBlock(db, RECEPTION, { ...input, end: "20:00" })).toMatchObject({ ok: false, error: "block.badTime" })
  })

  it("blocks new bookings and lists (but keeps) the affected ones", () => {
    const b = createLessonBooking(db, RECEPTION, { clientId, baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", start: "15:00", product: "single", instructorId: null, pay: "unpaid" })
    const r = createRental(db, RECEPTION, { clientId, baseId: "perla", sportId: "kayak", level: "beginner", qty: 1, date: "2026-07-16", start: "13:00", mode: "hours", hours: 2, insurance: false, pay: "unpaid" })
    if (!b.ok || !r.ok) throw new Error("setup")
    expect(affectedByBlock(db, { ...input, sports: ["kayak"] }).map((x) => x.id)).toEqual([r.value.id])
    const res = createBlock(db, RECEPTION, input)
    if (!res.ok) throw new Error(res.error)
    expect(res.value.affected.map((x) => x.id).sort()).toEqual([b.value.id, r.value.id].sort())
    expect(b.value.status).toBe("booked")
    const [slot] = findSlots(db, { baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", start: "14:00", staff: true })
    expect(slot).toMatchObject({ available: false, reason: "avail.blocked" })
    expect(removeBlock(db, RECEPTION, res.value.block.id).ok).toBe(true)
    const [again] = findSlots(db, { baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", start: "14:00", staff: true })
    expect(again!.available).toBe(true)
  })

  it("a sport-only block leaves the other sports bookable", () => {
    createBlock(db, RECEPTION, { ...input, sports: ["sup"] })
    const [surf] = findSlots(db, { baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", start: "14:00", staff: true })
    const [sup] = findSlots(db, { baseId: "perla", sportId: "sup", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", start: "14:00", staff: true })
    expect(surf!.available).toBe(true)
    expect(sup!.reason).toBe("avail.blocked")
  })
})
