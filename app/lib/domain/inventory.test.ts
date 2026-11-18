// app/lib/domain/inventory.test.ts
// Inventory items drive the bookable pool quantity; a change may not undercut today's bookings.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import { createClient } from "./clients"
import { createRental } from "./bookings"
import { addItem, inventoryTotals, linkedQty, removeItem, seedInventory, syncPoolQty, updateItem, type ItemInput } from "./inventory"

const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const INSTRUCTOR: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }

let db: Db
const pool = () => db.pools.find((p) => p.id === "perla-sup")!
const item = (over: Partial<ItemInput> = {}): ItemInput => ({ baseId: "perla", poolId: "perla-sup", category: "board", name: "SUP", size: "10'6\"", qty: 5, condition: "good", ...over })

beforeEach(() => {
  db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
})

describe("inventory items", () => {
  it("validates and checks roles", () => {
    expect(addItem(db, INSTRUCTOR, item())).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(addItem(db, RECEPTION, item({ qty: -1 }))).toMatchObject({ ok: false, error: "inv.qtyInvalid" })
    expect(addItem(db, RECEPTION, item({ qty: 1.5 }))).toMatchObject({ ok: false, error: "inv.qtyInvalid" })
    expect(addItem(db, RECEPTION, item({ name: " " }))).toMatchObject({ ok: false, error: "inv.nameRequired" })
    expect(addItem(db, RECEPTION, item({ baseId: "silistar" }))).toMatchObject({ ok: false, error: "inv.poolOtherBase" })
    expect(addItem(db, RECEPTION, item({ poolId: "nope" }))).toMatchObject({ ok: false, error: "settings.poolNotFound" })
  })

  it("pool qty = linked items in good / worn condition; repair is not bookable", () => {
    addItem(db, RECEPTION, item({ qty: 5 }))
    expect(pool().qty).toBe(5)
    const worn = addItem(db, RECEPTION, item({ qty: 3, condition: "worn" }))
    expect(pool().qty).toBe(8)
    if (!worn.ok) throw new Error()
    updateItem(db, RECEPTION, worn.value.id, { condition: "repair" })
    expect(pool().qty).toBe(5)
    addItem(db, RECEPTION, item({ poolId: null, category: "wetsuit", name: "Неопрен", qty: 10 }))
    expect(pool().qty).toBe(5)
    expect(linkedQty(db.inventory, "perla-sup")).toBe(5)
    expect(inventoryTotals(db.inventory)).toEqual({ items: 3, units: 18, bookable: 5, repair: 3 })
  })

  it("moving an item to another pool re-syncs both pools", () => {
    const a = addItem(db, RECEPTION, item({ qty: 4 }))
    addItem(db, RECEPTION, item({ poolId: "perla-kayak", category: "kayak", name: "Kayak", qty: 2 }))
    if (!a.ok) throw new Error()
    updateItem(db, RECEPTION, a.value.id, { poolId: "perla-kayak" })
    expect(pool().qty).toBe(0)
    expect(db.pools.find((p) => p.id === "perla-kayak")!.qty).toBe(6)
  })

  it("refuses a change that drops the pool below what is booked today", () => {
    const a = addItem(db, RECEPTION, item({ qty: 4 }))
    if (!a.ok) throw new Error()
    const c = createClient(db, { firstName: "A", lastName: "B", email: "a@b.cd", phone: "+359888000111", birthDate: "1990-01-01" })
    if (!c.ok) throw new Error()
    const r = createRental(db, RECEPTION, { clientId: c.value.id, baseId: "perla", sportId: "sup", level: "beginner", qty: 3, date: "2026-07-15", start: "11:00", mode: "hours", hours: 2, insurance: false, pay: "unpaid" })
    expect(r.ok).toBe(true)
    expect(updateItem(db, RECEPTION, a.value.id, { qty: 2 })).toMatchObject({ ok: false, error: "inv.belowBooked", params: { used: 3, qty: 2 } })
    expect(updateItem(db, RECEPTION, a.value.id, { condition: "repair" })).toMatchObject({ ok: false, error: "inv.belowBooked" })
    expect(removeItem(db, MANAGER, a.value.id)).toMatchObject({ ok: false, error: "inv.belowBooked" })
    expect(pool().qty).toBe(4)
    expect(updateItem(db, RECEPTION, a.value.id, { qty: 3 }).ok).toBe(true)
    // after closing time nothing is booked any more for today
    db.settings.demoNow = "2026-07-15T19:30"
    expect(removeItem(db, RECEPTION, a.value.id)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(removeItem(db, MANAGER, a.value.id).ok).toBe(true)
    expect(pool().qty).toBe(0)
  })

  it("syncPoolQty reports a missing pool", () => {
    expect(syncPoolQty(db, "nope").ok).toBe(false)
  })
})

describe("seedInventory", () => {
  it("linked items add up exactly to each pool's current qty", () => {
    const before = Object.fromEntries(db.pools.map((p) => [p.id, p.qty]))
    seedInventory(db)
    for (const p of db.pools) {
      expect(linkedQty(db.inventory, p.id)).toBe(before[p.id])
      syncPoolQty(db, p.id)
      expect(p.qty).toBe(before[p.id])
    }
    expect(db.inventory.some((i) => i.condition === "repair")).toBe(true)
    expect(db.inventory.some((i) => i.poolId === null && i.category === "wetsuit")).toBe(true)
  })
})
