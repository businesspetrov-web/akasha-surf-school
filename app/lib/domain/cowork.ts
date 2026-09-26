// app/lib/domain/cowork.ts
// Co-working: day access without a fixed seat, paid on site, limited seats per base
// (`settings.coworkSeats`, a placeholder until the school confirms it). A full day or a package
// gives 1 free coffee per day (marked); further coffees go onto the tab.
//
// ASSUMPTION (Work & Surf packages are still an open item): pass "pack" means the client already
// bought a co-working package elsewhere, so a check-in on it charges nothing. Pass "day" puts
// `settings.coworkDayPrice` onto the client's tab (optionally paid in cash right away).
import type { BaseId, CoworkVisit, Db, Result, TabEntry } from "@/types/domain"
import { uid } from "@/lib/ids"
import { canHandleMoney, clientName, clientOf, fail, ok, today, type Actor } from "./core"
import { addTabEntry, recordPayment } from "./tab"

export const FREE_COFFEE_ITEM = "m-espresso"

export function coworkToday(db: Db, baseId: BaseId, date = today(db)): CoworkVisit[] {
  return db.cowork.filter((v) => v.baseId === baseId && v.date === date)
}

export function coworkSeatsLeft(db: Db, baseId: BaseId, date = today(db)): number {
  return Math.max(0, db.settings.coworkSeats - coworkToday(db, baseId, date).length)
}

export function checkInCowork(
  db: Db,
  actor: Actor,
  input: { clientId: string; baseId: BaseId; pass: CoworkVisit["pass"]; payNowCash?: boolean },
): Result<CoworkVisit> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  if (!clientOf(db, input.clientId)) return fail("client.notFound")
  const date = today(db)
  if (db.cowork.some((v) => v.clientId === input.clientId && v.date === date)) return fail("cw.alreadyToday", { name: clientName(db, input.clientId) })
  if (coworkSeatsLeft(db, input.baseId, date) <= 0) return fail("cw.full", { seats: db.settings.coworkSeats })

  const visit: CoworkVisit = { id: uid("cw"), clientId: input.clientId, baseId: input.baseId, date, pass: input.pass, freeCoffeeTaken: false }
  db.cowork.push(visit)
  if (input.pass === "day" && db.settings.coworkDayPrice > 0) {
    const e = addTabEntry(db, { clientId: input.clientId, baseId: input.baseId, source: "coworking", description: "Co-working · ден", amount: db.settings.coworkDayPrice, refId: visit.id })
    if (input.payNowCash) recordPayment(db, { clientId: input.clientId, baseId: input.baseId, amount: e.amount, method: "cash", entryIds: [e.id], by: actor.id })
  }
  return ok(visit)
}

// The visit's coffee: the first one of the day is free (marked on the visit); every further one
// goes onto the tab at the menu's espresso price.
export function takeFreeCoffee(db: Db, actor: Actor, visitId: string): Result<{ free: boolean; entry: TabEntry | null }> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const v = db.cowork.find((x) => x.id === visitId)
  if (!v) return fail("cw.notFound")
  if (v.date !== today(db)) return fail("cw.notToday")
  if (!v.freeCoffeeTaken) {
    v.freeCoffeeTaken = true
    return ok({ free: true, entry: null })
  }
  const item = db.menu.find((m) => m.id === FREE_COFFEE_ITEM) ?? db.menu.find((m) => m.category === "coffee")
  if (!item) return fail("cw.noCoffee")
  const entry = addTabEntry(db, { clientId: v.clientId, baseId: v.baseId, source: "cafe", description: `1 × ${item.name.bg} (co-working)`, amount: item.price, refId: item.id })
  return ok({ free: false, entry })
}

// Undo a free-coffee mark set by mistake (same day only).
export function unmarkFreeCoffee(db: Db, actor: Actor, visitId: string): Result<CoworkVisit> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const v = db.cowork.find((x) => x.id === visitId)
  if (!v) return fail("cw.notFound")
  if (v.date !== today(db)) return fail("cw.notToday")
  v.freeCoffeeTaken = false
  return ok(v)
}
