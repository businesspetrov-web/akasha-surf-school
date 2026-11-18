// app/lib/domain/deposits.test.ts
// Deposits are held outside the tab; refund and retain are separate from returning the gear, and
// only a retained deposit becomes revenue.
import { beforeEach, describe, expect, it } from "vitest"
import type { Booking, Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import { createClient } from "./clients"
import { createLessonBooking, createRental, returnRental } from "./bookings"
import { balanceOf, turnover } from "./tab"
import { depositOf, depositsHeld, refundDeposit, retainDeposit, retainedAmount, seedDeposits, takeDeposit } from "./deposits"
import { signWaiver } from "./clients"

const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const INSTRUCTOR: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }

let db: Db
let clientId: string
let rental: Booking

beforeEach(() => {
  db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  db.settings.rentalDeposit = 50
  const c = createClient(db, { firstName: "A", lastName: "B", email: "a@b.cd", phone: "+359888000111", birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  clientId = c.value.id
  const r = createRental(db, RECEPTION, { clientId, baseId: "perla", sportId: "sup", level: "beginner", qty: 2, date: "2026-07-15", start: "09:30", mode: "hours", hours: 1, insurance: false, pay: "unpaid" })
  if (!r.ok) throw new Error(r.error)
  rental = r.value
})

describe("deposits", () => {
  it("rental bookings only, staff with money rights, default amount = setting × qty", () => {
    expect(takeDeposit(db, INSTRUCTOR, rental.id, null, "cash")).toMatchObject({ ok: false, error: "common.forbidden" })
    signWaiver(db, { role: "client", id: clientId, name: "A" }, clientId, "bg")
    const l = createLessonBooking(db, RECEPTION, { clientId, baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", start: "10:00", product: "single", instructorId: null, pay: "cash" })
    if (!l.ok) throw new Error(l.error)
    expect(takeDeposit(db, RECEPTION, l.value.id, null, "cash")).toMatchObject({ ok: false, error: "dep.rentalOnly" })
    expect(takeDeposit(db, RECEPTION, rental.id, 0, "cash")).toMatchObject({ ok: false, error: "dep.amountInvalid" })
    const d = takeDeposit(db, RECEPTION, rental.id, null, "cash")
    expect(d.ok && d.value.amount).toBe(100)
    expect(takeDeposit(db, RECEPTION, rental.id, 20, "cash")).toMatchObject({ ok: false, error: "dep.alreadyHeld" })
    expect(depositsHeld(db, "perla")).toMatchObject({ count: 1, total: 100 })
    expect(depositsHeld(db, "silistar").count).toBe(0)
  })

  it("a held deposit is not revenue and not on the tab", () => {
    const before = balanceOf(db, clientId).total
    takeDeposit(db, RECEPTION, rental.id, 80, "cash")
    expect(balanceOf(db, clientId).total).toBe(before)
    expect(turnover(db, "perla", "2026-07-15").total).toBe(0)
  })

  it("gear return is separate from the refund", () => {
    const d = takeDeposit(db, RECEPTION, rental.id, null, "cash")
    if (!d.ok) throw new Error()
    db.settings.demoNow = "2026-07-15T10:30"
    expect(returnRental(db, RECEPTION, rental.id).ok).toBe(true)
    expect(depositOf(db, rental.id)?.status).toBe("held")
    const r = refundDeposit(db, RECEPTION, d.value.id)
    expect(r.ok && r.value.status).toBe("refunded")
    expect(refundDeposit(db, RECEPTION, d.value.id)).toMatchObject({ ok: false, error: "dep.notHeld" })
    expect(turnover(db, "perla", "2026-07-15").total).toBe(0)
    expect(depositsHeld(db).count).toBe(0)
  })

  it("a retained deposit becomes revenue, paid at once (in full or in part)", () => {
    const d = takeDeposit(db, RECEPTION, rental.id, null, "cash")
    if (!d.ok) throw new Error()
    expect(retainDeposit(db, RECEPTION, d.value.id, " ")).toMatchObject({ ok: false, error: "dep.noteRequired" })
    expect(retainDeposit(db, RECEPTION, d.value.id, "fin", 150)).toMatchObject({ ok: false, error: "dep.retainRange" })
    const due = balanceOf(db, clientId).due
    const r = retainDeposit(db, MANAGER, d.value.id, "Счупен fin", 30)
    expect(r.ok && r.value.status).toBe("retained")
    expect(retainedAmount(db, d.value.id)).toBe(30)
    const tv = turnover(db, "perla", "2026-07-15")
    expect(tv.bySource.other).toBe(30)
    expect(tv.cash).toBe(30)
    expect(balanceOf(db, clientId).due).toBe(due) // paid at once, nothing new owed
  })

  it("seed: held on today's active rentals", () => {
    seedDeposits(db)
    expect(depositOf(db, rental.id)?.status).toBe("held")
  })
})
