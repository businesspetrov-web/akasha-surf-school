// app/lib/domain/tab.ts
// One running tab per client: lessons, rentals, café, co-working, umbrellas — always exact and in
// one place. A payment settles the whole remaining balance at once; an unpaid day rolls over.
import type { BaseId, Db, Payment, Result, Source, TabEntry } from "@/types/domain"
import { uid } from "@/lib/ids"
import { canHandleMoney, fail, money, ok, stamp, today, type Actor } from "./core"
import { notify } from "./notify"

export function addTabEntry(
  db: Db,
  e: { clientId: string | null; baseId: BaseId; source: Source; description: string; amount: number; refId?: string | null; date?: string },
): TabEntry {
  const entry: TabEntry = {
    id: uid("tab"),
    clientId: e.clientId,
    baseId: e.baseId,
    date: e.date ?? today(db),
    at: stamp(db),
    source: e.source,
    description: e.description,
    amount: money(e.amount),
    refId: e.refId ?? null,
    paymentId: null,
  }
  db.tab.push(entry)
  return entry
}

export interface Balance {
  total: number
  paid: number
  due: number
  oldDue: number // unpaid from previous days — triggers the "old debt" warning
  unpaid: TabEntry[]
  entries: TabEntry[]
}

export function balanceOf(db: Db, clientId: string): Balance {
  const entries = db.tab.filter((e) => e.clientId === clientId).sort((a, b) => a.at.localeCompare(b.at))
  const unpaid = entries.filter((e) => !e.paymentId)
  const total = money(entries.reduce((s, e) => s + e.amount, 0))
  const due = money(unpaid.reduce((s, e) => s + e.amount, 0))
  const oldDue = money(unpaid.filter((e) => e.date < today(db)).reduce((s, e) => s + e.amount, 0))
  return { total, paid: money(total - due), due, oldDue, unpaid, entries }
}

export function recordPayment(
  db: Db,
  p: { clientId: string | null; baseId: BaseId; amount: number; method: Payment["method"]; channel?: Payment["channel"]; entryIds: string[]; by: string; note?: string },
): Payment {
  const pay: Payment = {
    id: uid("pay"),
    clientId: p.clientId,
    baseId: p.baseId,
    date: today(db),
    at: stamp(db),
    amount: money(p.amount),
    method: p.method,
    channel: p.channel ?? null,
    entryIds: p.entryIds,
    by: p.by,
    refunded: false,
    note: p.note ?? "",
  }
  db.payments.push(pay)
  for (const id of p.entryIds) {
    const e = db.tab.find((x) => x.id === id)
    if (e) e.paymentId = pay.id
  }
  return pay
}

// Pays the client's whole remaining balance — at the bar in cash, or online (BORIKA / Apple Pay /
// Google Pay). Cash is staff-only; the client pays himself only online.
export function payBalance(
  db: Db,
  actor: Actor,
  clientId: string,
  method: "cash" | "online",
  baseId: BaseId,
  channel: Payment["channel"] = null,
): Result<Payment> {
  if (method === "cash" && !canHandleMoney(actor)) return fail("tab.cashStaffOnly")
  if (actor.role === "client" && actor.id !== clientId && !isParentOf(db, actor.id, clientId)) return fail("common.forbidden")
  const b = balanceOf(db, clientId)
  if (b.due <= 0) return fail("tab.nothingDue")
  const pay = recordPayment(db, {
    clientId,
    baseId,
    amount: b.due,
    method,
    channel,
    entryIds: b.unpaid.map((e) => e.id),
    by: actor.id,
  })
  if (method === "online") {
    notify(db, { channel: "email", audience: "client", to: clientId, subject: "email.paymentReceived", body: `€${pay.amount.toFixed(2)}`, refId: pay.id })
  }
  return ok(pay)
}

export function isParentOf(db: Db, parentId: string, childId: string): boolean {
  return db.clients.some((c) => c.id === childId && c.parentId === parentId)
}

// Anonymous quick sale or a sale onto a client's tab (café, bar). Only records the sale — no stock.
export function sell(
  db: Db,
  actor: Actor,
  s: { clientId: string | null; baseId: BaseId; lines: { itemId: string; qty: number }[]; payNowCash: boolean; source?: Source },
): Result<TabEntry[]> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  if (s.lines.length === 0) return fail("pos.empty")
  if (!s.clientId && !s.payNowCash) return fail("pos.anonymousMustPay")
  const entries: TabEntry[] = []
  for (const l of s.lines) {
    const item = db.menu.find((m) => m.id === l.itemId)
    if (!item || l.qty <= 0) continue
    entries.push(
      addTabEntry(db, {
        clientId: s.clientId,
        baseId: s.baseId,
        source: s.source ?? "cafe",
        description: `${l.qty} × ${item.name.bg}`,
        amount: item.price * l.qty,
        refId: item.id,
      }),
    )
  }
  if (entries.length === 0) return fail("pos.empty")
  if (s.payNowCash) {
    recordPayment(db, {
      clientId: s.clientId,
      baseId: s.baseId,
      amount: entries.reduce((n, e) => n + e.amount, 0),
      method: "cash",
      entryIds: entries.map((e) => e.id),
      by: actor.id,
    })
  }
  return ok(entries)
}

// A manual discount by reception/manager: a negative line on the tab, visible to the client.
export function discountTab(db: Db, actor: Actor, clientId: string, baseId: BaseId, kind: "percent" | "amount", value: number, note: string): Result<TabEntry> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  if (!(value > 0)) return fail("tab.discountPositive")
  const b = balanceOf(db, clientId)
  if (b.due <= 0) return fail("tab.nothingDue")
  const off = kind === "percent" ? (b.due * Math.min(value, 100)) / 100 : Math.min(value, b.due)
  return ok(addTabEntry(db, { clientId, baseId, source: "other", description: note ? `Отстъпка: ${note}` : "Отстъпка", amount: -off }))
}

// Daily takings of one base, by source and by payment method.
export function turnover(db: Db, baseId: BaseId | null, date: string) {
  const pays = db.payments.filter((p) => p.date === date && (!baseId || p.baseId === baseId) && !p.refunded)
  const bySource: Partial<Record<Source, number>> = {}
  for (const p of pays) {
    if (p.method === "credit") continue
    for (const id of p.entryIds) {
      const e = db.tab.find((x) => x.id === id)
      if (!e) continue
      bySource[e.source] = money((bySource[e.source] ?? 0) + e.amount)
    }
  }
  const cash = money(pays.filter((p) => p.method === "cash").reduce((s, p) => s + p.amount, 0))
  const online = money(pays.filter((p) => p.method === "online").reduce((s, p) => s + p.amount, 0))
  const credit = money(pays.filter((p) => p.method === "credit").reduce((s, p) => s + p.amount, 0))
  const open = money(
    db.tab.filter((e) => e.date === date && (!baseId || e.baseId === baseId) && !e.paymentId).reduce((s, e) => s + e.amount, 0),
  )
  return { bySource, cash, online, credit, total: money(cash + online), open, payments: pays }
}
