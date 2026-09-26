// app/lib/domain/pricing.ts
// Price = sport → level → instructor choice → individual/group → package/single.
// The base never changes the price. Client discounts are applied on top and always shown.
import type { Client, Db, EquipKind, Level, LessonType, Product, SportId, Tier } from "@/types/domain"
import { money, sportOf } from "./core"

export const PRODUCT_HOURS: Record<Product, number> = { single: 1, pack4: 4, pack7: 7 }
// A 4-hour package is valid for 5 days, a 7-hour one for 10 (counting the first lesson's day).
export const PRODUCT_DAYS: Record<Product, number> = { single: 1, pack4: 5, pack7: 10 }

export interface Quote {
  unit: number // per person (per session, or per package)
  seats: number
  subtotal: number
  instructorFee: number
  discount: number
  total: number
  hours: number
}

export function applyDiscount(client: Client | undefined, amount: number): number {
  const d = client?.discount
  if (!d || amount <= 0) return 0
  const off = d.kind === "percent" ? (amount * d.value) / 100 : d.value
  return money(Math.min(amount, off))
}

export function lessonQuote(
  db: Db,
  q: { sportId: SportId; level: Level; type: LessonType; product: Product; seats: number; instructorChosen: boolean; client?: Client },
): Quote {
  const sport = sportOf(db, q.sportId)
  let unit: number
  if (sport.flatPrice !== undefined) {
    unit = sport.flatPrice
  } else {
    const row = db.prices.find((p) => p.sportId === q.sportId && p.level === q.level && p.type === q.type)
    unit = row ? row[q.product] : 0
  }
  const subtotal = money(unit * q.seats)
  const instructorFee = q.instructorChosen ? db.settings.instructorChoiceFee : 0
  const discount = applyDiscount(q.client, subtotal)
  return {
    unit,
    seats: q.seats,
    subtotal,
    instructorFee,
    discount,
    total: money(subtotal + instructorFee - discount),
    hours: PRODUCT_HOURS[q.product],
  }
}

export type RentalMode = "hours" | "day" | "open"

export function rentalUnit(db: Db, kind: EquipKind, tier: Tier): { hour: number; day: number } {
  const p = db.rentalPrices.find((r) => r.kind === kind && r.tier === tier) ?? db.rentalPrices.find((r) => r.kind === kind)
  return { hour: p?.hour ?? 0, day: p?.day ?? 0 }
}

// Price of a rental for `qty` sets. An open rental is charged per STARTED hour on return.
export function rentalPrice(
  db: Db,
  kinds: { kind: EquipKind; tier: Tier }[],
  qty: number,
  mode: RentalMode,
  hours: number,
): number {
  let perSet = 0
  for (const k of kinds) {
    const u = rentalUnit(db, k.kind, k.tier)
    perSet += mode === "day" ? u.day : u.hour * Math.max(1, Math.ceil(hours))
  }
  return money(perSet * qty)
}
