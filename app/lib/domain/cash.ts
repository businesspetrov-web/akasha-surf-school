// app/lib/domain/cash.ts
// Daily takings and the cash desk close ("приключване на касата") per base. Cash is the only
// method on site; online goes through BORICA / Apple Pay / Google Pay. A real refund is done by the
// manager outside the system — the system only marks the payment as refunded.
import type { BaseId, CashClose, Db, Payment, Result } from "@/types/domain"
import { uid } from "@/lib/ids"
import { canHandleMoney, fail, isManager, money, ok, stamp, today, type Actor } from "./core"
import { notify } from "./notify"
import { turnover } from "./tab"

// Cash that should be in the drawer: every non-refunded cash payment of the base that day.
export function expectedCash(db: Db, baseId: BaseId, date: string): number {
  return money(db.payments.filter((p) => p.baseId === baseId && p.date === date && p.method === "cash" && !p.refunded).reduce((s, p) => s + p.amount, 0))
}

export function cashCloseOf(db: Db, baseId: BaseId, date: string): CashClose | undefined {
  return db.cashCloses.find((c) => c.baseId === baseId && c.date === date)
}

// The day of one base as the cash page shows it (turnover + the close, if any).
export function dayCash(db: Db, baseId: BaseId, date: string) {
  const t = turnover(db, baseId, date)
  return { ...t, expected: expectedCash(db, baseId, date), close: cashCloseOf(db, baseId, date) ?? null }
}

// Reception works on its own base and only today; the manager on any base and any past day.
function mayCloseFor(db: Db, actor: Actor, baseId: BaseId, date: string): Result<true> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  if (date > today(db)) return fail("cash.futureDay")
  if (actor.role === "reception") {
    const own = db.staff.find((s) => s.id === actor.id)?.baseId
    if (own && own !== baseId) return fail("common.forbidden")
    if (date !== today(db)) return fail("cash.receptionTodayOnly")
  }
  return ok(true)
}

export function closeCash(db: Db, actor: Actor, input: { baseId: BaseId; date: string; counted: number; note: string }): Result<CashClose> {
  const may = mayCloseFor(db, actor, input.baseId, input.date)
  if (!may.ok) return may
  if (!Number.isFinite(input.counted) || input.counted < 0) return fail("cash.countedInvalid")
  if (cashCloseOf(db, input.baseId, input.date)) return fail("cash.alreadyClosed")
  const expected = expectedCash(db, input.baseId, input.date)
  const counted = money(input.counted)
  const difference = money(counted - expected)
  const note = input.note.trim()
  if (difference !== 0 && !note) return fail("cash.noteRequired")
  const close: CashClose = { id: uid("cc"), baseId: input.baseId, date: input.date, expected, counted, difference, note, by: actor.id, at: stamp(db) }
  db.cashCloses.push(close)
  if (difference !== 0) {
    notify(db, { channel: "app", audience: "manager", to: "st-manager", subject: "notif.cashDifference", body: `${input.baseId} · ${input.date} · €${difference.toFixed(2)} · ${note}`, refId: close.id })
  }
  return ok(close)
}

// Only the manager reopens a closed day (e.g. a late payment or a counting mistake).
export function reopenCash(db: Db, actor: Actor, closeId: string): Result<CashClose> {
  if (!isManager(actor)) return fail("common.forbidden")
  const c = db.cashCloses.find((x) => x.id === closeId)
  if (!c) return fail("cash.closeNotFound")
  db.cashCloses = db.cashCloses.filter((x) => x.id !== closeId)
  return ok(c)
}

// Marks a payment as refunded — the money itself is returned manually by the manager.
export function markRefund(db: Db, actor: Actor, paymentId: string, note: string): Result<Payment> {
  if (!isManager(actor)) return fail("common.forbidden")
  const p = db.payments.find((x) => x.id === paymentId)
  if (!p) return fail("cash.paymentNotFound")
  if (p.refunded) return fail("cash.alreadyRefunded")
  if (!note.trim()) return fail("cash.refundNoteRequired")
  p.refunded = true
  p.note = p.note ? `${p.note} · ${note.trim()}` : note.trim()
  return ok(p)
}

// Previous closes (manager history), newest first.
export function closeHistory(db: Db, baseId: BaseId | null): CashClose[] {
  return db.cashCloses.filter((c) => !baseId || c.baseId === baseId).sort((a, b) => b.date.localeCompare(a.date) || a.baseId.localeCompare(b.baseId))
}
