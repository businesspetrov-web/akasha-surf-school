// app/lib/domain/cowork.test.ts
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { createClient } from "./clients"
import type { Actor } from "./core"
import { balanceOf } from "./tab"
import { checkInCowork, coworkSeatsLeft, takeFreeCoffee, unmarkFreeCoffee } from "./cowork"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }

describe("co-working", () => {
  let db: Db
  const ids: string[] = []
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
    db.settings.coworkSeats = 3
    ids.length = 0
    for (let i = 0; i < 5; i++) {
      const c = createClient(db, { firstName: `Клиент${i}`, lastName: "Тест", email: `c${i}@example.com`, phone: "+359888000111", birthDate: "1990-01-01" })
      if (!c.ok) throw new Error(c.error)
      ids.push(c.value.id)
    }
  })

  it("a day pass charges the day price onto the tab; a package charges nothing", () => {
    const d = checkInCowork(db, RECEPTION, { clientId: ids[0]!, baseId: "perla", pass: "day" })
    const p = checkInCowork(db, RECEPTION, { clientId: ids[1]!, baseId: "perla", pass: "pack" })
    expect(d.ok && p.ok).toBe(true)
    expect(balanceOf(db, ids[0]!).due).toBe(db.settings.coworkDayPrice)
    expect(db.tab.at(-1)).toMatchObject({ source: "coworking" })
    expect(balanceOf(db, ids[1]!).total).toBe(0)
  })

  it("a day pass can be paid in cash right away", () => {
    checkInCowork(db, RECEPTION, { clientId: ids[0]!, baseId: "perla", pass: "day", payNowCash: true })
    expect(balanceOf(db, ids[0]!)).toMatchObject({ due: 0, paid: db.settings.coworkDayPrice })
  })

  it("respects the seat limit and one visit per client per day", () => {
    for (const id of ids.slice(0, 3)) expect(checkInCowork(db, RECEPTION, { clientId: id, baseId: "perla", pass: "pack" }).ok).toBe(true)
    expect(coworkSeatsLeft(db, "perla")).toBe(0)
    expect(checkInCowork(db, RECEPTION, { clientId: ids[3]!, baseId: "perla", pass: "pack" })).toMatchObject({ ok: false, error: "cw.full" })
    expect(checkInCowork(db, RECEPTION, { clientId: ids[0]!, baseId: "silistar", pass: "pack" })).toMatchObject({ ok: false, error: "cw.alreadyToday" })
    db.settings.demoNow = "2026-07-16T09:00"
    expect(checkInCowork(db, RECEPTION, { clientId: ids[0]!, baseId: "perla", pass: "pack" }).ok).toBe(true)
  })

  it("1 free coffee per day; the next ones go onto the tab at the espresso price", () => {
    const v = checkInCowork(db, RECEPTION, { clientId: ids[0]!, baseId: "perla", pass: "pack" })
    if (!v.ok) throw new Error(v.error)
    const first = takeFreeCoffee(db, RECEPTION, v.value.id)
    expect(first).toMatchObject({ ok: true, value: { free: true, entry: null } })
    expect(v.value.freeCoffeeTaken).toBe(true)
    expect(balanceOf(db, ids[0]!).due).toBe(0)
    const second = takeFreeCoffee(db, RECEPTION, v.value.id)
    expect(second).toMatchObject({ ok: true, value: { free: false } })
    const espresso = db.menu.find((m) => m.id === "m-espresso")!.price
    expect(balanceOf(db, ids[0]!).due).toBe(espresso)
    expect(unmarkFreeCoffee(db, RECEPTION, v.value.id).ok).toBe(true)
    expect(v.value.freeCoffeeTaken).toBe(false)
  })

  it("is handled by reception / manager only", () => {
    const instr: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }
    expect(checkInCowork(db, instr, { clientId: ids[0]!, baseId: "perla", pass: "day" })).toMatchObject({ ok: false, error: "common.forbidden" })
  })
})
