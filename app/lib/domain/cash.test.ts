// app/lib/domain/cash.test.ts
// Daily close per base: expected vs counted, the note rule, one close per day, refunds.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import { createClient } from "./clients"
import { sell, turnover } from "./tab"
import { closeCash, dayCash, expectedCash, markRefund, reopenCash } from "./cash"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const RECEPTION_SIL: Actor = { role: "reception", id: "st-rec-silistar", name: "Петър" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }

describe("cash desk", () => {
  let db: Db
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
    sell(db, RECEPTION, { clientId: null, baseId: "perla", lines: [{ itemId: "m-cappuccino", qty: 2 }], payNowCash: true })
    sell(db, RECEPTION, { clientId: null, baseId: "perla", lines: [{ itemId: "m-water", qty: 1 }], payNowCash: true })
  })

  it("expected cash equals the cash payments of the base and day", () => {
    const t = turnover(db, "perla", "2026-07-15")
    expect(expectedCash(db, "perla", "2026-07-15")).toBe(t.cash)
    expect(expectedCash(db, "silistar", "2026-07-15")).toBe(0)
    expect(dayCash(db, "perla", "2026-07-15").close).toBeNull()
  })

  it("a difference needs a note; one close per base per day", () => {
    const exp = expectedCash(db, "perla", "2026-07-15")
    expect(closeCash(db, RECEPTION, { baseId: "perla", date: "2026-07-15", counted: exp - 2, note: "" })).toMatchObject({ ok: false, error: "cash.noteRequired" })
    const c = closeCash(db, RECEPTION, { baseId: "perla", date: "2026-07-15", counted: exp - 2, note: "грешно ресто" })
    expect(c.ok && c.value.difference).toBe(-2)
    expect(db.notifications.some((n) => n.subject === "notif.cashDifference")).toBe(true)
    expect(closeCash(db, RECEPTION, { baseId: "perla", date: "2026-07-15", counted: exp, note: "" })).toMatchObject({ ok: false, error: "cash.alreadyClosed" })
  })

  it("reception closes only its own base and only today; manager reopens", () => {
    expect(closeCash(db, RECEPTION_SIL, { baseId: "perla", date: "2026-07-15", counted: 0, note: "x" })).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(closeCash(db, RECEPTION, { baseId: "perla", date: "2026-07-14", counted: 0, note: "" })).toMatchObject({ ok: false, error: "cash.receptionTodayOnly" })
    expect(closeCash(db, RECEPTION, { baseId: "perla", date: "2026-07-15", counted: -1, note: "" })).toMatchObject({ ok: false, error: "cash.countedInvalid" })
    const c = closeCash(db, RECEPTION, { baseId: "perla", date: "2026-07-15", counted: expectedCash(db, "perla", "2026-07-15"), note: "" })
    if (!c.ok) throw new Error(c.error)
    expect(c.value.difference).toBe(0)
    expect(reopenCash(db, RECEPTION, c.value.id)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(reopenCash(db, MANAGER, c.value.id).ok).toBe(true)
    expect(db.cashCloses).toHaveLength(0)
    expect(closeCash(db, MANAGER, { baseId: "perla", date: "2026-07-14", counted: 0, note: "" }).ok).toBe(true)
    expect(closeCash(db, MANAGER, { baseId: "perla", date: "2026-07-16", counted: 0, note: "" })).toMatchObject({ ok: false, error: "cash.futureDay" })
  })

  it("markRefund is manager-only, needs a note and removes the payment from the takings", () => {
    const c = createClient(db, { firstName: "Р", lastName: "Ф", email: "r@example.com", phone: "+359888000999", birthDate: "1990-01-01" })
    if (!c.ok) throw new Error(c.error)
    const pay = db.payments[0]!
    const before = turnover(db, "perla", "2026-07-15").cash
    expect(markRefund(db, RECEPTION, pay.id, "x")).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(markRefund(db, MANAGER, pay.id, " ")).toMatchObject({ ok: false, error: "cash.refundNoteRequired" })
    expect(markRefund(db, MANAGER, pay.id, "върнати в брой").ok).toBe(true)
    expect(pay.refunded).toBe(true)
    expect(turnover(db, "perla", "2026-07-15").cash).toBe(before - pay.amount)
    expect(markRefund(db, MANAGER, pay.id, "again")).toMatchObject({ ok: false, error: "cash.alreadyRefunded" })
  })
})
