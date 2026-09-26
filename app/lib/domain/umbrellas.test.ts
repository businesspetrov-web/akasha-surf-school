// app/lib/domain/umbrellas.test.ts
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { createClient } from "./clients"
import type { Actor } from "./core"
import { balanceOf, turnover } from "./tab"
import {
  cancelReservation,
  chargeUmbrella,
  extendHold,
  GUEST,
  holdUntil,
  markArrived,
  releaseExpired,
  reserveSpot,
  seatWalkIn,
  spotState,
} from "./umbrellas"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const TODAY = "2026-07-15"

describe("umbrellas & sunbeds", () => {
  let db: Db, clientId: string, client: Actor
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = `${TODAY}T09:30`
    const c = createClient(db, { firstName: "Тест", lastName: "Клиент", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
    if (!c.ok) throw new Error(c.error)
    clientId = c.value.id
    client = { role: "client", id: clientId, name: "Тест" }
  })

  const reserve = (actor: Actor, over: Partial<Parameters<typeof reserveSpot>[2]> = {}) =>
    reserveSpot(db, actor, { spotId: "sp-3", date: TODAY, clientId: null, name: "Иван Гост", phone: "+359 888 111 222", arriveBy: "11:00", ...over })

  it("13 spots at Perla: 10 sets at €15 and 3 shades at €20", () => {
    expect(db.spots).toHaveLength(13)
    expect(db.spots.filter((s) => s.kind === "set").every((s) => s.price === 15)).toBe(true)
    expect(db.spots.filter((s) => s.kind === "shade").every((s) => s.price === 20)).toBe(true)
  })

  it("a guest reserves a concrete number online without prepayment; the spot shows as taken", () => {
    const r = reserve(GUEST)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value.paid).toBe(false)
    expect(r.value.source).toBe("online")
    expect(db.payments).toHaveLength(0)
    expect(spotState(db, "sp-3", TODAY)).toBe("reserved")
    expect(reserve(RECEPTION, { name: "Друг" })).toMatchObject({ ok: false, error: "umb.taken" })
    expect(reserve(RECEPTION, { date: "2026-07-16" }).ok).toBe(true) // another day is free
  })

  it("validates date, time, name and phone", () => {
    expect(reserve(GUEST, { date: "2026-07-14" })).toMatchObject({ ok: false, error: "umb.past" })
    expect(reserve(GUEST, { date: "2026-10-05" })).toMatchObject({ ok: false, error: "umb.outOfSeason" })
    expect(reserve(GUEST, { arriveBy: "09:00" })).toMatchObject({ ok: false, error: "umb.arrivePast" })
    expect(reserve(GUEST, { phone: "" })).toMatchObject({ ok: false, error: "umb.phoneRequired" })
    expect(reserve(GUEST, { name: " " })).toMatchObject({ ok: false, error: "umb.nameRequired" })
    expect(reserve(GUEST, { clientId })).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(reserve(client, { clientId }).ok).toBe(true)
  })

  it("holds until 1h after the arrival time, then releases the spot; reception can extend", () => {
    const a = reserve(GUEST)
    const b = reserve(GUEST, { spotId: "sp-4" })
    if (!a.ok || !b.ok) throw new Error("setup")
    expect(holdUntil(db, a.value)).toBe("12:00")
    db.settings.demoNow = `${TODAY}T11:20`
    expect(spotState(db, "sp-3", TODAY)).toBe("late")
    expect(extendHold(db, RECEPTION, b.value.id, "12:00")).toMatchObject({ ok: false, error: "umb.extendLater" })
    expect(extendHold(db, RECEPTION, b.value.id, "13:00").ok).toBe(true)
    expect(extendHold(db, client, b.value.id, "14:00")).toMatchObject({ ok: false, error: "common.forbidden" })
    db.settings.demoNow = `${TODAY}T12:01`
    expect(spotState(db, "sp-3", TODAY)).toBe("free")
    const released = releaseExpired(db)
    expect(released.map((r) => r.id)).toEqual([a.value.id])
    expect(a.value.status).toBe("released")
    expect(b.value.status).toBe("reserved")
    expect(reserve(RECEPTION, { name: "Нов гост" }).ok).toBe(true) // the released spot can be booked again
  })

  it("arrival → occupied → charged onto the client's tab", () => {
    const r = reserve(RECEPTION, { clientId, name: "", spotId: "sp-11" })
    if (!r.ok) throw new Error(r.error)
    expect(markArrived(db, RECEPTION, r.value.id).ok).toBe(true)
    expect(spotState(db, "sp-11", TODAY)).toBe("occupied")
    expect(chargeUmbrella(db, RECEPTION, r.value.id, "tab").ok).toBe(true)
    expect(spotState(db, "sp-11", TODAY)).toBe("paid")
    expect(balanceOf(db, clientId).due).toBe(20)
    expect(db.tab.at(-1)).toMatchObject({ source: "umbrella", amount: 20, refId: r.value.id })
    expect(chargeUmbrella(db, RECEPTION, r.value.id, "cash")).toMatchObject({ ok: false, error: "umb.alreadyPaid" })
    expect(cancelReservation(db, RECEPTION, r.value.id)).toMatchObject({ ok: false, error: "umb.paidCannotCancel" })
  })

  it("walk-ins pay cash; a tab needs a client", () => {
    expect(seatWalkIn(db, RECEPTION, { spotId: "sp-5", clientId: null, name: "Турист", phone: "", pay: "tab" })).toMatchObject({ ok: false, error: "umb.tabNeedsClient" })
    const w = seatWalkIn(db, RECEPTION, { spotId: "sp-5", clientId: null, name: "Турист", phone: "", pay: "cash" })
    expect(w.ok).toBe(true)
    expect(spotState(db, "sp-5", TODAY)).toBe("paid")
    expect(turnover(db, "perla", TODAY).bySource.umbrella).toBe(15)
    expect(turnover(db, "perla", TODAY).cash).toBe(15)
  })

  it("a client cancels only his own reservation", () => {
    const mine = reserve(client, { clientId })
    const other = reserve(GUEST, { spotId: "sp-6" })
    if (!mine.ok || !other.ok) throw new Error("setup")
    expect(cancelReservation(db, client, other.value.id)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(cancelReservation(db, client, mine.value.id).ok).toBe(true)
    expect(spotState(db, "sp-3", TODAY)).toBe("free")
  })
})
