// app/lib/domain/expenses.test.ts
// Reception and manager enter expenses; only the manager sees the history.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import { addExpense, expenseTotals, removeExpense, visibleExpenses } from "./expenses"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const INSTRUCTOR: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }
const CLIENT: Actor = { role: "client", id: "cli-x", name: "X" }

describe("expenses", () => {
  let db: Db
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
  })
  const input = { date: "2026-07-15", baseId: "perla" as const, category: "Гориво", amount: 42.5, note: " бус " }

  it("validates amount, category, date and role", () => {
    expect(addExpense(db, INSTRUCTOR, input)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(addExpense(db, CLIENT, input)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(addExpense(db, RECEPTION, { ...input, amount: 0 })).toMatchObject({ ok: false, error: "expenses.amountPositive" })
    expect(addExpense(db, RECEPTION, { ...input, amount: Number.NaN })).toMatchObject({ ok: false, error: "expenses.amountPositive" })
    expect(addExpense(db, RECEPTION, { ...input, category: "Нещо" })).toMatchObject({ ok: false, error: "expenses.categoryInvalid" })
    expect(addExpense(db, RECEPTION, { ...input, date: "2026-07-16" })).toMatchObject({ ok: false, error: "expenses.futureDate" })
    expect(addExpense(db, RECEPTION, { ...input, date: "2026-07-14" })).toMatchObject({ ok: false, error: "expenses.receptionTodayOnly" })
    expect(addExpense(db, RECEPTION, { ...input, baseId: "silistar" })).toMatchObject({ ok: false, error: "common.forbidden" })
    const e = addExpense(db, RECEPTION, input)
    expect(e.ok && e.value.note).toBe("бус")
    expect(e.ok && e.value.by).toBe("st-rec-perla")
    expect(addExpense(db, MANAGER, { ...input, date: "2026-07-10", baseId: "silistar" }).ok).toBe(true)
  })

  it("reception sees only its own entries of today; the manager sees everything", () => {
    addExpense(db, RECEPTION, input)
    addExpense(db, MANAGER, { ...input, amount: 10 })
    addExpense(db, MANAGER, { ...input, date: "2026-07-01", amount: 7.5, category: "Наем" })
    db.expenses.push({ id: "old", date: "2026-07-14", baseId: "perla", category: "Гориво", amount: 5, note: "", by: "st-rec-perla" })
    expect(visibleExpenses(db, RECEPTION).map((e) => e.amount)).toEqual([42.5])
    expect(visibleExpenses(db, MANAGER)).toHaveLength(4)
    expect(visibleExpenses(db, INSTRUCTOR)).toHaveLength(0)
    const t = expenseTotals(visibleExpenses(db, MANAGER))
    expect(t.total).toBe(65)
    expect(Object.values(t.byCategory).reduce((s, v) => s + v, 0)).toBe(t.total)
  })

  it("only the manager removes an entry", () => {
    const e = addExpense(db, RECEPTION, input)
    if (!e.ok) throw new Error(e.error)
    expect(removeExpense(db, RECEPTION, e.value.id)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(removeExpense(db, MANAGER, e.value.id).ok).toBe(true)
    expect(db.expenses).toHaveLength(0)
  })
})
