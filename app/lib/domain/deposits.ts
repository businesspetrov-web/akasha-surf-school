// app/lib/domain/deposits.ts
// Rental deposits: cash (or card) held while the gear is out. A held deposit is NOT revenue and is
// never on the client's tab. Returning the gear (returnRental) is a separate step from settling
// the deposit: it is refunded, or retained (e.g. damage) — only a retained deposit becomes revenue,
// as an "other" tab line paid at once, so it shows in the day's takings.
import type { BaseId, Db, Deposit, Result } from "@/types/domain"
import { uid } from "@/lib/ids"
import { canHandleMoney, fail, money, ok, stamp, type Actor } from "./core"
import { addTabEntry, recordPayment } from "./tab"

export const DEFAULT_DEPOSIT = 50

export function defaultDeposit(db: Db, qty: number): number {
  return money((db.settings.rentalDeposit ?? DEFAULT_DEPOSIT) * Math.max(1, qty))
}

export function depositOf(db: Db, bookingId: string): Deposit | undefined {
  // the held one first, otherwise the latest settled one
  const list = db.deposits.filter((d) => d.bookingId === bookingId)
  return list.find((d) => d.status === "held") ?? list[list.length - 1]
}

export function takeDeposit(db: Db, actor: Actor, bookingId: string, amount: number | null, method: Deposit["method"]): Result<Deposit> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const b = db.bookings.find((x) => x.id === bookingId)
  if (!b || b.kind !== "rental") return fail("dep.rentalOnly")
  if (b.status !== "booked") return fail("book.notActive")
  if (method !== "cash" && method !== "card") return fail("dep.methodInvalid")
  const value = amount === null ? defaultDeposit(db, b.seats) : amount
  if (!Number.isFinite(value) || value <= 0 || value > 10000) return fail("dep.amountInvalid")
  if (db.deposits.some((d) => d.bookingId === bookingId && d.status === "held")) return fail("dep.alreadyHeld")
  const dep: Deposit = {
    id: uid("dep"),
    bookingId,
    clientId: b.clientId,
    baseId: b.baseId,
    amount: money(value),
    method,
    takenAt: stamp(db),
    takenBy: actor.id,
    status: "held",
    settledAt: null,
    settledBy: null,
    note: "",
  }
  db.deposits.push(dep)
  return ok(dep)
}

function held(db: Db, actor: Actor, depositId: string): Result<Deposit> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const d = db.deposits.find((x) => x.id === depositId)
  if (!d) return fail("dep.notFound")
  if (d.status !== "held") return fail("dep.notHeld")
  return ok(d)
}

export function refundDeposit(db: Db, actor: Actor, depositId: string, note = ""): Result<Deposit> {
  const r = held(db, actor, depositId)
  if (!r.ok) return r
  const d = r.value
  d.status = "refunded"
  d.settledAt = stamp(db)
  d.settledBy = actor.id
  d.note = note.trim()
  return ok(d)
}

// Keeps the deposit (or part of it — the rest is handed back) and books the kept amount as revenue.
export function retainDeposit(db: Db, actor: Actor, depositId: string, note: string, amount?: number): Result<Deposit> {
  const r = held(db, actor, depositId)
  if (!r.ok) return r
  const d = r.value
  const text = note.trim()
  if (!text) return fail("dep.noteRequired")
  const kept = amount === undefined ? d.amount : amount
  if (!Number.isFinite(kept) || kept <= 0 || kept > d.amount) return fail("dep.retainRange", { max: d.amount })
  const code = db.bookings.find((b) => b.id === d.bookingId)?.code ?? ""
  const entry = addTabEntry(db, { clientId: d.clientId, baseId: d.baseId, source: "other", description: `Задържан депозит · ${code} · ${text}`, amount: kept, refId: d.id })
  recordPayment(db, {
    clientId: d.clientId,
    baseId: d.baseId,
    amount: kept,
    method: d.method === "cash" ? "cash" : "online",
    channel: d.method === "card" ? "card" : null,
    entryIds: [entry.id],
    by: actor.id,
    note: "deposit",
  })
  d.status = "retained"
  d.settledAt = stamp(db)
  d.settledBy = actor.id
  d.note = kept < d.amount ? `${text} (${money(kept)} / ${d.amount})` : text
  return ok(d)
}

// Kept part of a retained deposit (the revenue line), 0 otherwise.
export function retainedAmount(db: Db, depositId: string): number {
  return money(db.tab.filter((e) => e.refId === depositId && e.source === "other").reduce((n, e) => n + e.amount, 0))
}

export function depositsHeld(db: Db, baseId?: BaseId | null): { count: number; total: number; list: Deposit[] } {
  const list = db.deposits.filter((d) => d.status === "held" && (!baseId || d.baseId === baseId))
  return { count: list.length, total: money(list.reduce((n, d) => n + d.amount, 0)), list }
}

// ---- Demo data ---------------------------------------------------------------------------------

// Deposits held on today's active rentals, and a few settled ones on earlier returned rentals.
export function seedDeposits(db: Db): void {
  const day = db.settings.demoNow.slice(0, 10)
  let n = 0
  const add = (bookingId: string, status: Deposit["status"], note = "") => {
    const b = db.bookings.find((x) => x.id === bookingId)!
    const at = b.createdAt
    const settled = status === "held" ? null : (b.returnedAt ?? at)
    db.deposits.push({
      id: `dep-${++n}`,
      bookingId,
      clientId: b.clientId,
      baseId: b.baseId,
      amount: defaultDeposit(db, b.seats),
      method: n % 3 === 0 ? "card" : "cash",
      takenAt: at,
      takenBy: b.createdBy,
      status,
      settledAt: settled,
      settledBy: status === "held" ? null : b.createdBy,
      note,
    })
  }
  for (const b of db.bookings) if (b.kind === "rental" && b.date === day && b.status === "booked") add(b.id, "held")
  const past = db.bookings.filter((b) => b.kind === "rental" && b.date < day && b.status === "completed").slice(-6)
  for (const b of past) add(b.id, "refunded")
}
