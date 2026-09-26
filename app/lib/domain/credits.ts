// app/lib/domain/credits.ts
// Cancellation credits (vouchers). Every credit expires on the season end — no exceptions.
import type { Credit, Db } from "@/types/domain"
import { uid } from "@/lib/ids"
import { money, stamp, today } from "./core"

export function grantCredit(db: Db, clientId: string, amount: number, reason: string): Credit | null {
  if (amount <= 0) return null
  const c: Credit = {
    id: uid("crd"),
    clientId,
    amount: money(amount),
    used: 0,
    reason,
    createdAt: stamp(db),
    expiresOn: db.settings.seasonEnd,
  }
  db.credits.push(c)
  return c
}

export function creditAvailable(db: Db, clientId: string): number {
  const d = today(db)
  return money(db.credits.filter((c) => c.clientId === clientId && c.expiresOn >= d).reduce((s, c) => s + (c.amount - c.used), 0))
}

// Spends up to `amount` of the client's credits, oldest first. Returns what was actually spent.
export function spendCredit(db: Db, clientId: string, amount: number): number {
  const d = today(db)
  let left = money(amount)
  for (const c of db.credits.filter((x) => x.clientId === clientId && x.expiresOn >= d).sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (left <= 0) break
    const take = Math.min(left, money(c.amount - c.used))
    c.used = money(c.used + take)
    left = money(left - take)
  }
  return money(amount - left)
}
