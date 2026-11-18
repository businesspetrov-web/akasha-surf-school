// app/lib/domain/inventory.ts
// Physical stock by item, size and condition. Items linked to a bookable pool drive that pool's
// quantity: pool qty = linked items in "good" / "worn" condition (items in repair are not
// bookable). A change that would leave fewer boards than are already booked today is refused.
import type { BaseId, Db, InventoryItem, Result } from "@/types/domain"
import { uid } from "@/lib/ids"
import { toMin } from "@/lib/time"
import { equipmentUsed } from "./availability"
import { baseOf, canHandleMoney, fail, isManager, nowHm, ok, today, type Actor } from "./core"
import { seedDeposits } from "./deposits"

export const CATEGORIES: InventoryItem["category"][] = ["board", "sail", "wetsuit", "lycra", "vest", "paddle", "kayak", "accessory"]
export const CONDITIONS: InventoryItem["condition"][] = ["good", "worn", "repair"]

export interface ItemInput {
  baseId: BaseId
  poolId: string | null
  category: InventoryItem["category"]
  name: string
  size: string
  qty: number
  condition: InventoryItem["condition"]
  note?: string
}

export const bookable = (i: Pick<InventoryItem, "condition">): boolean => i.condition !== "repair"

export function linkedQty(items: InventoryItem[], poolId: string): number {
  return items.filter((i) => i.poolId === poolId && bookable(i)).reduce((n, i) => n + i.qty, 0)
}

// The most units of a pool in use at once for the rest of today (from now until closing).
export function peakUseToday(db: Db, poolId: string): number {
  const pool = db.pools.find((p) => p.id === poolId)
  if (!pool) return 0
  const close = toMin(baseOf(db, pool.baseId).close)
  const date = today(db)
  let peak = 0
  for (let m = Math.min(toMin(nowHm(db)), close - 1); m < close; m += 15) {
    peak = Math.max(peak, equipmentUsed(db, poolId, date, m, m + 15))
  }
  return peak
}

function validate(db: Db, i: ItemInput): Result<true> {
  if (!db.bases.some((b) => b.id === i.baseId)) return fail("inv.baseRequired")
  if (!CATEGORIES.includes(i.category)) return fail("inv.categoryInvalid")
  if (!CONDITIONS.includes(i.condition)) return fail("inv.conditionInvalid")
  if (!i.name.trim()) return fail("inv.nameRequired")
  if (!Number.isInteger(i.qty) || i.qty < 0 || i.qty > 1000) return fail("inv.qtyInvalid")
  if (i.poolId) {
    const pool = db.pools.find((p) => p.id === i.poolId)
    if (!pool) return fail("settings.poolNotFound")
    if (pool.baseId !== i.baseId) return fail("inv.poolOtherBase")
  }
  return ok(true)
}

// Applies `next` as the new item list if every affected pool still covers today's bookings.
function commit(db: Db, next: InventoryItem[], poolIds: (string | null)[]): Result<true> {
  for (const poolId of new Set(poolIds.filter((p): p is string => !!p))) {
    const qty = linkedQty(next, poolId)
    const used = peakUseToday(db, poolId)
    if (qty < used) return fail("inv.belowBooked", { used, qty })
  }
  db.inventory = next
  for (const poolId of new Set(poolIds.filter((p): p is string => !!p))) syncPoolQty(db, poolId)
  return ok(true)
}

// Sets the bookable pool quantity to the sum of its linked, bookable items.
export function syncPoolQty(db: Db, poolId: string): Result<number> {
  const pool = db.pools.find((p) => p.id === poolId)
  if (!pool) return fail("settings.poolNotFound")
  pool.qty = linkedQty(db.inventory, poolId)
  return ok(pool.qty)
}

export function addItem(db: Db, actor: Actor, input: ItemInput): Result<InventoryItem> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const v = validate(db, input)
  if (!v.ok) return v
  const item: InventoryItem = {
    id: uid("inv"),
    baseId: input.baseId,
    poolId: input.poolId,
    category: input.category,
    name: input.name.trim(),
    size: input.size.trim(),
    qty: input.qty,
    condition: input.condition,
    note: (input.note ?? "").trim(),
  }
  const c = commit(db, [...db.inventory, item], [item.poolId])
  if (!c.ok) return c
  return ok(item)
}

export function updateItem(db: Db, actor: Actor, id: string, patch: Partial<ItemInput>): Result<InventoryItem> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const cur = db.inventory.find((i) => i.id === id)
  if (!cur) return fail("inv.notFound")
  const merged: ItemInput = { ...cur, ...patch }
  const v = validate(db, merged)
  if (!v.ok) return v
  const item: InventoryItem = { ...cur, ...merged, name: merged.name.trim(), size: merged.size.trim(), note: (merged.note ?? "").trim() }
  const c = commit(db, db.inventory.map((i) => (i.id === id ? item : i)), [cur.poolId, item.poolId])
  if (!c.ok) return c
  return ok(item)
}

export function removeItem(db: Db, actor: Actor, id: string): Result<true> {
  if (!isManager(actor)) return fail("common.forbidden")
  const cur = db.inventory.find((i) => i.id === id)
  if (!cur) return fail("inv.notFound")
  return commit(db, db.inventory.filter((i) => i.id !== id), [cur.poolId])
}

export interface InventoryTotals {
  items: number
  units: number
  bookable: number
  repair: number
}

export function inventoryTotals(items: InventoryItem[]): InventoryTotals {
  return {
    items: items.length,
    units: items.reduce((n, i) => n + i.qty, 0),
    bookable: items.filter((i) => i.poolId && bookable(i)).reduce((n, i) => n + i.qty, 0),
    repair: items.filter((i) => i.condition === "repair").reduce((n, i) => n + i.qty, 0),
  }
}

// ---- Demo data ---------------------------------------------------------------------------------

type Tpl = [InventoryItem["category"], string, string, number] // category, name, size, share

const POOL_ITEMS: Record<string, Tpl[]> = {
  "surf_board:beginner": [
    ["board", "Soft-top", "8'0\"", 0.6],
    ["board", "Soft-top", "9'0\"", 0.4],
  ],
  "surf_board:advanced": [
    ["board", "Funboard", "7'2\"", 0.5],
    ["board", "Shortboard", "6'2\"", 0.5],
  ],
  "windsurf_board:beginner": [["board", "Starter board", "180 L", 1]],
  "windsurf_board:advanced": [["board", "Freeride board", "120 L", 1]],
  "windsurf_sail:": [
    ["sail", "Sail", "4.5 m²", 0.5],
    ["sail", "Sail", "5.5 m²", 0.5],
  ],
  "sup_board:": [
    ["board", "SUP all-round", "10'6\"", 0.65],
    ["board", "SUP touring", "11'6\"", 0.35],
  ],
  "kayak:": [["kayak", "Sit-on-top kayak", "single", 1]],
}

// Items for every pool whose bookable quantities add up exactly to the pool's current qty (some
// worn, plus a board in repair that is not counted), gear that is not linked to any pool, and the
// demo deposits (held on today's active rentals, a few refunded).
export function seedInventory(db: Db): void {
  let n = 0
  const push = (i: Omit<InventoryItem, "id" | "note"> & { note?: string }) => {
    if (i.qty > 0) db.inventory.push({ note: "", ...i, id: `inv-${++n}` })
  }
  for (const pool of db.pools) {
    const tpl = POOL_ITEMS[`${pool.kind}:${pool.tier ?? ""}`] ?? [["accessory", pool.kind, "", 1] as Tpl]
    let left = pool.qty
    tpl.forEach(([category, name, size, share], k) => {
      const qty = k === tpl.length - 1 ? left : Math.min(left, Math.round(pool.qty * share))
      left -= qty
      // one or two units of each line are worn — still bookable
      const worn = qty >= 4 ? 1 : 0
      push({ baseId: pool.baseId, poolId: pool.id, category, name, size, qty: qty - worn, condition: "good" })
      push({ baseId: pool.baseId, poolId: pool.id, category, name, size, qty: worn, condition: "worn", note: "Драскотини, годна" })
    })
    if (pool.kind === "surf_board" && pool.tier === "beginner") {
      push({ baseId: pool.baseId, poolId: pool.id, category: "board", name: "Soft-top", size: "8'0\"", qty: 1, condition: "repair", note: "Пукнат fin box" })
    }
  }
  for (const baseId of ["perla", "silistar"] as BaseId[]) {
    const big = baseId === "perla" ? 1 : 0.6
    const q = (x: number) => Math.max(1, Math.round(x * big))
    for (const size of ["XS", "S", "M", "L", "XL"]) push({ baseId, poolId: null, category: "wetsuit", name: "Неопрен 3/2", size, qty: q(size === "M" || size === "L" ? 6 : 3), condition: "good" })
    push({ baseId, poolId: null, category: "wetsuit", name: "Детски неопрен", size: "8–12 г.", qty: q(4), condition: "good" })
    for (const size of ["S", "M", "L"]) push({ baseId, poolId: null, category: "lycra", name: "Ликра", size, qty: q(8), condition: "good" })
    push({ baseId, poolId: null, category: "vest", name: "Спасителна жилетка", size: "възрастен", qty: q(10), condition: "good" })
    push({ baseId, poolId: null, category: "vest", name: "Спасителна жилетка", size: "дете", qty: q(6), condition: "good" })
    push({ baseId, poolId: null, category: "paddle", name: "SUP гребло (регулируемо)", size: "170–220 cm", qty: q(12), condition: "good" })
    push({ baseId, poolId: null, category: "paddle", name: "Каяк гребло", size: "220 cm", qty: q(6), condition: "worn" })
    push({ baseId, poolId: null, category: "accessory", name: "Leash", size: "8'", qty: q(14), condition: "good" })
  }
  seedDeposits(db)
}
