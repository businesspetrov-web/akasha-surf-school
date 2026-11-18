// app/lib/domain/ledger.ts
// Payments beyond "pay the whole tab": partial payments (a split line keeps the tab exact), advance
// payments (money on account before services), family balances (parent + children) and the payment
// register with a CSV export. Builds on tab.ts without changing it.
import type { BaseId, Client, Db, Payment, Result, Source, TabEntry } from "@/types/domain"
import { uid } from "@/lib/ids"
import { addDays } from "@/lib/time"
import { canHandleMoney, clientName, clientOf, fail, money, ok, today, type Actor } from "./core"
import { childrenOf } from "./clients"
import { notify } from "./notify"
import { addTabEntry, balanceOf, recordPayment, type Balance } from "./tab"

export type PayMethod = "cash" | "online"

export const PARTIAL_SUFFIX = " (частично)"

// What the desk picks in the UI: cash, or an online channel.
export type PayChoice = "cash" | "card" | "apple_pay" | "google_pay"
export function choiceToMethod(c: PayChoice): { method: PayMethod; channel: Payment["channel"] } {
  return c === "cash" ? { method: "cash", channel: null } : { method: "online", channel: c }
}

// ---- partial payment --------------------------------------------------------------------------

// Pays part of the client's due. Unpaid credits/discounts (negative lines) are always settled with
// it; then the positive lines oldest first. A line only partly covered is split into a paid part and
// an unpaid remainder, so balanceOf() stays exact to the cent.
export function payPartial(
  db: Db,
  actor: Actor,
  clientId: string,
  amount: number,
  method: PayMethod,
  baseId: BaseId,
  channel: Payment["channel"] = null,
): Result<Payment> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  if (!clientOf(db, clientId)) return fail("client.notFound")
  const b = balanceOf(db, clientId)
  const amt = money(Number(amount))
  if (b.due <= 0) return fail("tab.nothingDue")
  if (!Number.isFinite(amt) || amt <= 0 || amt > b.due) return fail("ledger.amountInvalid", { max: b.due })

  const negatives = b.unpaid.filter((e) => e.amount < 0)
  const positives = b.unpaid.filter((e) => e.amount > 0)
  const ids = negatives.map((e) => e.id)
  let left = money(amt - negatives.reduce((n, e) => n + e.amount, 0)) // what the positive lines must cover
  for (const e of positives) {
    if (left <= 0) break
    if (e.amount <= left) {
      ids.push(e.id)
      left = money(left - e.amount)
      continue
    }
    // split: e keeps the paid part, a new unpaid line carries the remainder
    const rest: TabEntry = { ...e, id: uid("tab"), amount: money(e.amount - left), paymentId: null, description: suffix(e.description) }
    e.amount = money(left)
    e.description = suffix(e.description)
    db.tab.splice(db.tab.indexOf(e) + 1, 0, rest)
    ids.push(e.id)
    left = 0
  }
  const pay = recordPayment(db, { clientId, baseId, amount: amt, method, channel: method === "online" ? (channel ?? "card") : null, entryIds: ids, by: actor.id, note: "partial" })
  if (method === "online") notify(db, { channel: "email", audience: "client", to: clientId, subject: "email.paymentReceived", body: `€${pay.amount.toFixed(2)}`, refId: pay.id })
  return ok(pay)
}

function suffix(d: string): string {
  return d.endsWith(PARTIAL_SUFFIX) ? d : d + PARTIAL_SUFFIX
}

// ---- advance payment --------------------------------------------------------------------------

// Money on account before any service: a paid "advance" line (+amount, counted in the takings) and
// an unpaid "advance" line (−amount) that offsets the next charges. balanceOf().due < 0 = on account.
export function payAdvance(
  db: Db,
  actor: Actor,
  clientId: string,
  amount: number,
  method: PayMethod,
  baseId: BaseId,
  channel: Payment["channel"] = null,
): Result<Payment> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  if (!clientOf(db, clientId)) return fail("client.notFound")
  const amt = money(Number(amount))
  if (!Number.isFinite(amt) || amt <= 0) return fail("ledger.amountPositive")
  const paid = addTabEntry(db, { clientId, baseId, source: "advance", description: "Аванс (платен)", amount: amt })
  const pay = recordPayment(db, { clientId, baseId, amount: amt, method, channel: method === "online" ? (channel ?? "card") : null, entryIds: [paid.id], by: actor.id, note: "advance" })
  addTabEntry(db, { clientId, baseId, source: "advance", description: "Аванс по сметка", amount: -amt, refId: pay.id })
  notify(db, { channel: "email", audience: "client", to: clientId, subject: "email.advanceReceived", body: `€${amt.toFixed(2)}`, refId: pay.id })
  return ok(pay)
}

// Money the client has on account (0 when he owes).
export function onAccount(db: Db, clientId: string): number {
  const due = balanceOf(db, clientId).due
  return due < 0 ? money(-due) : 0
}

// ---- family -----------------------------------------------------------------------------------

export interface FamilyMember {
  client: Client
  balance: Balance
}
export interface FamilyBalance {
  parentId: string
  members: FamilyMember[]
  due: number // net: > 0 owed, < 0 on account
  outstanding: number
  onAccount: number
  entries: TabEntry[]
}

// Parent + children in one view. Accepts the parent's or a child's id.
export function familyBalance(db: Db, parentId: string): FamilyBalance {
  const c = clientOf(db, parentId)
  const rootId = c?.parentId ?? parentId
  const root = clientOf(db, rootId)
  const people = [...(root ? [root] : []), ...childrenOf(db, rootId)]
  const members = people.map((client) => ({ client, balance: balanceOf(db, client.id) }))
  const due = money(members.reduce((n, m) => n + m.balance.due, 0))
  return {
    parentId: rootId,
    members,
    due,
    outstanding: money(members.reduce((n, m) => n + Math.max(0, m.balance.due), 0)),
    onAccount: money(members.reduce((n, m) => n + Math.max(0, -m.balance.due), 0)),
    entries: members.flatMap((m) => m.balance.entries).sort((a, b) => a.at.localeCompare(b.at)),
  }
}

export function hasFamily(db: Db, clientId: string): boolean {
  const c = clientOf(db, clientId)
  if (!c) return false
  return !!c.parentId || childrenOf(db, c.id).length > 0
}

// ---- open balances ----------------------------------------------------------------------------

export interface OpenBalance {
  clientId: string
  name: string
  parentId: string | null
  due: number
  oldDue: number
  lastAt: string
}

// Every client whose net balance is not zero. With a base: only clients with open lines there.
export function openBalances(db: Db, f: { baseId?: BaseId | null } = {}): OpenBalance[] {
  const ids = new Set<string>()
  for (const e of db.tab) if (e.clientId && !e.paymentId && (!f.baseId || e.baseId === f.baseId)) ids.add(e.clientId)
  const out: OpenBalance[] = []
  for (const id of ids) {
    const c = clientOf(db, id)
    if (!c) continue
    const b = balanceOf(db, id)
    if (b.due === 0) continue
    out.push({ clientId: id, name: clientName(db, id), parentId: c.parentId, due: b.due, oldDue: b.oldDue, lastAt: b.unpaid.at(-1)?.at ?? "" })
  }
  return out.sort((a, b) => b.due - a.due)
}

// ---- payment register -------------------------------------------------------------------------

export interface RegisterFilter {
  from?: string | null
  to?: string | null
  baseId?: BaseId | null
  method?: Payment["method"] | null
  clientId?: string | null
}

export interface RegisterRow {
  id: string
  date: string
  time: string
  clientId: string | null
  client: string
  baseId: BaseId
  base: string
  method: Payment["method"]
  channel: Payment["channel"]
  amount: number
  sources: Source[]
  refunded: boolean
  kind: "full" | "partial" | "advance"
  by: string
}

export function paymentRegister(db: Db, f: RegisterFilter = {}): RegisterRow[] {
  return db.payments
    .filter((p) => (!f.from || p.date >= f.from) && (!f.to || p.date <= f.to) && (!f.baseId || p.baseId === f.baseId) && (!f.method || p.method === f.method) && (!f.clientId || p.clientId === f.clientId))
    .sort((a, b) => b.at.localeCompare(a.at))
    .map((p) => {
      const sources = new Set<Source>()
      for (const id of p.entryIds) {
        const e = db.tab.find((x) => x.id === id)
        if (e) sources.add(e.source)
      }
      return {
        id: p.id,
        date: p.date,
        time: p.at.slice(11, 16),
        clientId: p.clientId,
        client: p.clientId ? clientName(db, p.clientId) : "",
        baseId: p.baseId,
        base: db.bases.find((b) => b.id === p.baseId)?.name.bg ?? p.baseId,
        method: p.method,
        channel: p.channel,
        amount: p.amount,
        sources: [...sources],
        refunded: p.refunded,
        kind: p.note === "advance" ? "advance" : p.note === "partial" ? "partial" : "full",
        by: p.by,
      }
    })
}

export function registerTotals(rows: RegisterRow[]) {
  const live = rows.filter((r) => !r.refunded)
  const sum = (m: Payment["method"]) => money(live.filter((r) => r.method === m).reduce((n, r) => n + r.amount, 0))
  const cash = sum("cash")
  const online = sum("online")
  const credit = sum("credit")
  return { cash, online, credit, total: money(cash + online), count: live.length, refunded: money(rows.filter((r) => r.refunded).reduce((n, r) => n + r.amount, 0)) }
}

const BG_METHOD: Record<Payment["method"], string> = { cash: "В брой", online: "Онлайн", credit: "Кредит" }
const BG_CHANNEL: Record<string, string> = { card: "Карта", apple_pay: "Apple Pay", google_pay: "Google Pay" }
const BG_SOURCE: Record<Source, string> = {
  lesson: "Уроци",
  rental: "Наеми",
  cafe: "Кафене",
  coworking: "Co-working",
  umbrella: "Чадъри",
  event: "Събития",
  insurance: "Застраховки",
  advance: "Аванс",
  other: "Други",
}
const BG_KIND = { full: "Пълно", partial: "Частично", advance: "Аванс" } as const

function cell(v: string): string {
  return /[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

// Semicolon-separated, UTF-8 with BOM, BG headers and decimal comma — opens directly in BG Excel.
export function toCsv(rows: RegisterRow[]): string {
  const head = ["Дата", "Час", "Клиент", "База", "Метод", "Канал", "Сума (EUR)", "Вид", "Източници", "Възстановено"]
  const lines = rows.map((r) =>
    [
      `${r.date.slice(8, 10)}.${r.date.slice(5, 7)}.${r.date.slice(0, 4)}`,
      r.time,
      r.client || "Анонимна продажба",
      r.base,
      BG_METHOD[r.method],
      r.channel ? (BG_CHANNEL[r.channel] ?? r.channel) : "",
      r.amount.toFixed(2).replace(".", ","),
      BG_KIND[r.kind],
      r.sources.map((s) => BG_SOURCE[s]).join(", "),
      r.refunded ? "Да" : "Не",
    ]
      .map(cell)
      .join(";"),
  )
  return "﻿" + [head.join(";"), ...lines].join("\r\n") + "\r\n"
}

// ---- demo data --------------------------------------------------------------------------------

// Two advance payments and one partial payment, using the demo clock and existing demo clients.
export function seedLedger(db: Db): void {
  const savedNow = db.settings.demoNow
  const d0 = today(db)
  const perla: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
  const silistar: Actor = { role: "reception", id: "st-rec-silistar", name: "Петър" }

  // Advance: John Miller left €100 on account when he arrived; Anna paid €60 online ahead.
  db.settings.demoNow = `${addDays(d0, -2)}T10:15`
  if (clientOf(db, "cli-john-miller")) payAdvance(db, perla, "cli-john-miller", 100, "cash", "perla")
  db.settings.demoNow = `${addDays(d0, -1)}T18:40`
  if (clientOf(db, "cli-anna-schmidt")) payAdvance(db, silistar, "cli-anna-schmidt", 60, "online", "silistar", "apple_pay")

  // Partial: the client with the largest open tab paid half of it in cash this morning.
  db.settings.demoNow = savedNow
  const candidates = db.clients
    .filter((c) => !c.deleted && c.id !== "cli-john-miller" && c.id !== "cli-anna-schmidt")
    .map((c) => ({ id: c.id, due: balanceOf(db, c.id).due }))
    .filter((x) => x.due >= 20)
    .sort((a, b) => b.due - a.due || a.id.localeCompare(b.id))
  const target = candidates[0]
  if (target) {
    db.settings.demoNow = `${d0}T${savedNow.slice(11, 16) > "09:15" ? "09:15" : savedNow.slice(11, 16)}`
    const unpaid = balanceOf(db, target.id).unpaid
    payPartial(db, perla, target.id, Math.floor(target.due / 2), "cash", unpaid[0]?.baseId ?? "perla")
  }
  db.settings.demoNow = savedNow
}
