// app/lib/domain/expenses.ts
// Expenses are entered by reception and the manager; only the manager sees the history and totals.
// Reception sees just what it entered itself today (a confirmation).
import type { BaseId, Db, Expense, Result } from "@/types/domain"
import { uid } from "@/lib/ids"
import { canHandleMoney, fail, isManager, money, ok, today, type Actor } from "./core"

const DATE = /^\d{4}-\d{2}-\d{2}$/

export interface ExpenseInput {
  date: string
  baseId: BaseId
  category: string
  amount: number
  note: string
}

export function validateExpense(db: Db, actor: Actor, e: ExpenseInput): Result<true> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  if (!DATE.test(e.date)) return fail("expenses.dateInvalid")
  if (e.date > today(db)) return fail("expenses.futureDate")
  if (!db.bases.some((b) => b.id === e.baseId)) return fail("expenses.baseInvalid")
  if (!db.settings.expenseCategories.includes(e.category)) return fail("expenses.categoryInvalid")
  if (!Number.isFinite(e.amount) || e.amount <= 0) return fail("expenses.amountPositive")
  if (e.amount > 100000) return fail("expenses.amountTooLarge")
  if (actor.role === "reception") {
    const own = db.staff.find((s) => s.id === actor.id)?.baseId
    if (own && own !== e.baseId) return fail("common.forbidden")
    if (e.date !== today(db)) return fail("expenses.receptionTodayOnly")
  }
  return ok(true)
}

export function addExpense(db: Db, actor: Actor, input: ExpenseInput): Result<Expense> {
  const v = validateExpense(db, actor, input)
  if (!v.ok) return v
  const exp: Expense = {
    id: uid("exp"),
    date: input.date,
    baseId: input.baseId,
    category: input.category,
    amount: money(input.amount),
    note: input.note.trim(),
    by: actor.id,
  }
  db.expenses.push(exp)
  return ok(exp)
}

// Manager only — to correct a mistaken entry.
export function removeExpense(db: Db, actor: Actor, id: string): Result<Expense> {
  if (!isManager(actor)) return fail("common.forbidden")
  const e = db.expenses.find((x) => x.id === id)
  if (!e) return fail("expenses.notFound")
  db.expenses = db.expenses.filter((x) => x.id !== id)
  return ok(e)
}

// What an actor may see: the manager everything, reception only its own entries of today.
export function visibleExpenses(db: Db, actor: Actor): Expense[] {
  const list = isManager(actor) ? db.expenses : actor.role === "reception" ? db.expenses.filter((e) => e.by === actor.id && e.date === today(db)) : []
  return [...list].sort((a, b) => b.date.localeCompare(a.date))
}

export function expenseTotals(list: Expense[]): { total: number; byCategory: Record<string, number> } {
  const byCategory: Record<string, number> = {}
  for (const e of list) byCategory[e.category] = money((byCategory[e.category] ?? 0) + e.amount)
  return { total: money(list.reduce((s, e) => s + e.amount, 0)), byCategory }
}
