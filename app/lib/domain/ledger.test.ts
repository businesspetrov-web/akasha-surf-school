// app/lib/domain/ledger.test.ts
// Partial and advance payments, family balances and the payment register / CSV.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { buildSeed, emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import { createClient } from "./clients"
import { addTabEntry, balanceOf, payBalance, turnover } from "./tab"
import { familyBalance, hasFamily, onAccount, openBalances, payAdvance, payPartial, paymentRegister, registerTotals, seedLedger, toCsv } from "./ledger"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const IVA: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }

function mk(db: Db, first: string, parentId: string | null = null): string {
  const c = createClient(db, { firstName: first, lastName: "Тестов", email: parentId ? "" : `${first}@example.com`, phone: "+359888000111", birthDate: parentId ? "2016-01-01" : "1990-01-01", parentId } as Parameters<typeof createClient>[1])
  if (!c.ok) throw new Error(c.error)
  return c.value.id
}
const line = (db: Db, clientId: string, amount: number, description = "Ред") => addTabEntry(db, { clientId, baseId: "perla", source: "cafe", description, amount })

describe("ledger", () => {
  let db: Db, cid: string
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
    cid = mk(db, "Иван")
  })

  it("partial payment: staff only, 0 < amount ≤ due", () => {
    line(db, cid, 30)
    expect(payPartial(db, IVA, cid, 10, "cash", "perla")).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(payPartial(db, RECEPTION, cid, 0, "cash", "perla")).toMatchObject({ ok: false, error: "ledger.amountInvalid" })
    expect(payPartial(db, RECEPTION, cid, 31, "cash", "perla")).toMatchObject({ ok: false, error: "ledger.amountInvalid" })
    expect(payPartial(db, RECEPTION, "nobody", 5, "cash", "perla")).toMatchObject({ ok: false, error: "client.notFound" })
  })

  it("partial split keeps every sum exact (oldest first, the cut line is split)", () => {
    line(db, cid, 20, "Кафе 1")
    db.settings.demoNow = "2026-07-15T10:00"
    line(db, cid, 35.5, "Кафе 2")
    db.settings.demoNow = "2026-07-15T10:30"
    line(db, cid, 12.3, "Кафе 3")
    const totalBefore = balanceOf(db, cid).total
    const p = payPartial(db, RECEPTION, cid, 41.2, "cash", "perla")
    if (!p.ok) throw new Error(p.error)
    const b = balanceOf(db, cid)
    expect(b.total).toBe(totalBefore)
    expect(b.paid).toBe(41.2)
    expect(b.due).toBe(26.6)
    const paidLines = db.tab.filter((e) => e.paymentId === p.value.id)
    expect(paidLines.reduce((n, e) => n + e.amount, 0)).toBeCloseTo(41.2, 2)
    expect(paidLines.map((e) => e.description)).toEqual(["Кафе 1", "Кафе 2 (частично)"])
    expect(b.unpaid.map((e) => [e.description, e.amount])).toEqual([["Кафе 2 (частично)", 14.3], ["Кафе 3", 12.3]])
    // the rest settles exactly
    const rest = payBalance(db, RECEPTION, cid, "cash", "perla")
    expect(rest.ok && rest.value.amount).toBe(26.6)
    expect(balanceOf(db, cid).due).toBe(0)
  })

  it("partial payment settles unpaid negative lines (discounts) with it", () => {
    line(db, cid, 50)
    addTabEntry(db, { clientId: cid, baseId: "perla", source: "other", description: "Отстъпка", amount: -10 })
    const p = payPartial(db, RECEPTION, cid, 15, "cash", "perla")
    if (!p.ok) throw new Error(p.error)
    expect(balanceOf(db, cid).due).toBe(25)
    expect(turnover(db, "perla", "2026-07-15").cash).toBe(15)
  })

  it("advance: counted in the takings, due goes negative; then a lesson nets the due to 0", () => {
    expect(payAdvance(db, IVA, cid, 50, "cash", "perla")).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(payAdvance(db, RECEPTION, cid, 0, "cash", "perla")).toMatchObject({ ok: false, error: "ledger.amountPositive" })
    const a = payAdvance(db, RECEPTION, cid, 50, "cash", "perla")
    if (!a.ok) throw new Error(a.error)
    const t = turnover(db, "perla", "2026-07-15")
    expect(t.cash).toBe(50)
    expect(t.bySource.advance).toBe(50)
    expect(balanceOf(db, cid).due).toBe(-50)
    expect(onAccount(db, cid)).toBe(50)
    expect(payBalance(db, RECEPTION, cid, "cash", "perla")).toMatchObject({ ok: false, error: "tab.nothingDue" })
    addTabEntry(db, { clientId: cid, baseId: "perla", source: "lesson", description: "Сърф · AK-1", amount: 50 })
    expect(balanceOf(db, cid).due).toBe(0)
    expect(onAccount(db, cid)).toBe(0)
    // a bigger bill: only the difference is paid
    addTabEntry(db, { clientId: cid, baseId: "perla", source: "cafe", description: "Кафе", amount: 8 })
    const rest = payBalance(db, RECEPTION, cid, "cash", "perla")
    expect(rest.ok && rest.value.amount).toBe(8)
  })

  it("family balance: parent + children, due per person and in total", () => {
    const kid1 = mk(db, "Алекс", cid)
    const kid2 = mk(db, "Ема", cid)
    line(db, cid, 10)
    line(db, kid1, 25)
    line(db, kid2, 15)
    payAdvance(db, RECEPTION, kid2, 40, "cash", "perla")
    expect(hasFamily(db, cid)).toBe(true)
    expect(hasFamily(db, kid1)).toBe(true)
    const f = familyBalance(db, kid1) // a child's id resolves to the whole family
    expect(f.parentId).toBe(cid)
    expect(f.members.map((m) => m.balance.due)).toEqual([10, 25, -25])
    expect(f.due).toBe(10)
    expect(f.outstanding).toBe(35)
    expect(f.onAccount).toBe(25)
    const loner = mk(db, "Самотен")
    expect(hasFamily(db, loner)).toBe(false)
    expect(familyBalance(db, loner).members).toHaveLength(1)
  })

  it("open balances list owed and on-account clients", () => {
    const other = mk(db, "Петър")
    line(db, cid, 10)
    payAdvance(db, RECEPTION, other, 30, "cash", "perla")
    const ob = openBalances(db)
    expect(ob.map((x) => [x.clientId, x.due])).toEqual([[cid, 10], [other, -30]])
    expect(openBalances(db, { baseId: "silistar" })).toHaveLength(0)
  })

  it("payment register filters, totals and CSV", () => {
    line(db, cid, 20)
    payPartial(db, RECEPTION, cid, 12.5, "cash", "perla")
    db.settings.demoNow = "2026-07-16T11:00"
    payAdvance(db, MANAGER, cid, 30, "online", "silistar", "apple_pay")
    const all = paymentRegister(db)
    expect(all).toHaveLength(2)
    expect(all[0]).toMatchObject({ date: "2026-07-16", time: "11:00", method: "online", channel: "apple_pay", amount: 30, sources: ["advance"], kind: "advance", baseId: "silistar" })
    expect(all[1]).toMatchObject({ kind: "partial", sources: ["cafe"], amount: 12.5 })
    expect(paymentRegister(db, { from: "2026-07-16" })).toHaveLength(1)
    expect(paymentRegister(db, { to: "2026-07-15", baseId: "perla", method: "cash", clientId: cid })).toHaveLength(1)
    expect(paymentRegister(db, { method: "credit" })).toHaveLength(0)
    expect(registerTotals(all)).toMatchObject({ cash: 12.5, online: 30, total: 42.5, count: 2 })
    const csv = toCsv(all)
    expect(csv.startsWith("﻿Дата;Час;Клиент;База;Метод")).toBe(true)
    const rows = csv.trim().split("\r\n")
    expect(rows).toHaveLength(3)
    expect(rows[1]).toContain("16.07.2026;11:00;Иван Тестов;")
    expect(rows[1]).toContain(";30,00;Аванс;Аванс;Не")
    expect(rows[2]).toContain(";В брой;;12,50;Частично;Кафене;Не")
  })

  it("CSV escapes semicolons and quotes", () => {
    const c = mk(db, 'Ана;"Мария"')
    line(db, c, 5)
    payBalance(db, RECEPTION, c, "cash", "perla")
    expect(toCsv(paymentRegister(db))).toContain('"Ана;""Мария"" Тестов"')
  })
})

describe("seedLedger", () => {
  it("adds two advances and one partial payment, clock unchanged", () => {
    const db = buildSeed()
    const before = db.payments.length
    seedLedger(db)
    expect(db.settings.demoNow).toBe("2026-07-15T09:30")
    const added = db.payments.slice(before)
    expect(added.filter((p) => p.note === "advance")).toHaveLength(2)
    expect(added.filter((p) => p.note === "partial")).toHaveLength(1)
    expect(onAccount(db, "cli-john-miller")).toBeGreaterThanOrEqual(0)
  })
})
