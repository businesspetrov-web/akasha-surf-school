// app/lib/domain/events.test.ts
// Camps (slot + equipment holds) and online events (sign-up, deadline, capacity, payment).
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import { createClient, signWaiver } from "./clients"
import { createLessonBooking } from "./bookings"
import { equipmentUsed } from "./availability"
import { balanceOf } from "./tab"
import { boardsNeeded, cancelEvent, cancelSignup, createCampBlock, createEvent, removeBlock, signUp, signupPaid, spotsLeft, updateEvent, type EventInput } from "./events"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const INSTRUCTOR: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }

function setup(): { db: Db; clientId: string; client: Actor } {
  const db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  const c = createClient(db, { firstName: "Тест", lastName: "Клиент", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  const client: Actor = { role: "client", id: c.value.id, name: "Тест" }
  signWaiver(db, client, c.value.id, "bg")
  return { db, clientId: c.value.id, client }
}

function newClient(db: Db, n: number): string {
  const c = createClient(db, { firstName: `К${n}`, lastName: "Тест", email: `c${n}@example.com`, phone: `+35988800${String(1000 + n)}`, birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  return c.value.id
}

const EVENT: EventInput = {
  title: { bg: "Paddle Out", en: "" },
  description: { bg: "Залез", en: "" },
  baseId: "perla",
  date: "2026-07-18",
  start: "18:30",
  durationMin: 60,
  capacity: 2,
  price: 10,
  boardRentalPrice: 8,
}

describe("camps and blocks", () => {
  let db: Db, clientId: string, client: Actor
  beforeEach(() => ({ db, clientId, client } = setup()))

  it("holds equipment inside opening hours and lists the affected bookings", () => {
    const b = createLessonBooking(db, client, { clientId, baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-17", start: "10:00", product: "single", instructorId: null, pay: "online" })
    expect(b.ok).toBe(true)
    const res = createCampBlock(db, RECEPTION, { baseId: "perla", date: "2026-07-17", start: "09:00", end: "11:00", equipment: [{ poolId: "perla-surf-beg", qty: 6 }], reason: "Лагер" })
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value.block.kind).toBe("camp")
    expect(res.value.affected.map((x) => x.id)).toEqual([b.ok ? b.value.id : ""])
    expect(equipmentUsed(db, "perla-surf-beg", "2026-07-17", 600, 660)).toBe(7) // 6 held + 1 lesson
    expect(db.notifications.some((n) => n.subject === "notif.blockAffects")).toBe(true)
  })

  it("validates time, reason, equipment and role", () => {
    const base = { baseId: "perla" as const, date: "2026-07-17", start: "08:00", end: "10:00", equipment: [], reason: "Лагер" }
    expect(createCampBlock(db, RECEPTION, base)).toMatchObject({ ok: false, error: "events.outsideHours" })
    expect(createCampBlock(db, RECEPTION, { ...base, start: "17:00", end: "19:30" })).toMatchObject({ ok: false, error: "events.outsideHours" })
    expect(createCampBlock(db, RECEPTION, { ...base, start: "11:00", end: "10:00" })).toMatchObject({ ok: false, error: "events.endBeforeStart" })
    expect(createCampBlock(db, RECEPTION, { ...base, start: "09:00", reason: " " })).toMatchObject({ ok: false, error: "events.reasonRequired" })
    expect(createCampBlock(db, RECEPTION, { ...base, start: "09:00", equipment: [{ poolId: "perla-surf-beg", qty: 11 }] })).toMatchObject({ ok: false, error: "events.equipOverPool" })
    expect(createCampBlock(db, RECEPTION, { ...base, start: "09:00", equipment: [{ poolId: "sil-sup", qty: 1 }] })).toMatchObject({ ok: false, error: "avail.noEquipmentAtBase" })
    expect(createCampBlock(db, INSTRUCTOR, { ...base, start: "09:00" })).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(createCampBlock(db, RECEPTION, { ...base, start: "09:00", equipment: [{ poolId: "perla-surf-beg", qty: 10 }] }).ok).toBe(true)
  })

  it("removing a block frees the equipment", () => {
    const res = createCampBlock(db, MANAGER, { baseId: "perla", date: "2026-07-17", start: "17:00", end: "19:00", equipment: [{ poolId: "perla-sup", qty: 4 }], reason: "Лагер" })
    if (!res.ok) throw new Error(res.error)
    expect(equipmentUsed(db, "perla-sup", "2026-07-17", 1020, 1080)).toBe(4)
    expect(removeBlock(db, INSTRUCTOR, res.value.block.id).ok).toBe(false)
    expect(removeBlock(db, RECEPTION, res.value.block.id).ok).toBe(true)
    expect(equipmentUsed(db, "perla-sup", "2026-07-17", 1020, 1080)).toBe(0)
    expect(removeBlock(db, RECEPTION, res.value.block.id)).toMatchObject({ ok: false, error: "events.blockNotFound" })
  })
})

describe("online events", () => {
  let db: Db, clientId: string, client: Actor
  beforeEach(() => ({ db, clientId, client } = setup()))

  it("creates with validation; only reception/manager", () => {
    expect(createEvent(db, client, EVENT)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(createEvent(db, RECEPTION, { ...EVENT, title: { bg: "", en: "x" } })).toMatchObject({ ok: false, error: "events.titleRequired" })
    expect(createEvent(db, RECEPTION, { ...EVENT, capacity: 0 })).toMatchObject({ ok: false, error: "events.capacityMin" })
    expect(createEvent(db, RECEPTION, { ...EVENT, price: -1 })).toMatchObject({ ok: false, error: "events.priceInvalid" })
    expect(createEvent(db, RECEPTION, { ...EVENT, date: "2026-07-01" })).toMatchObject({ ok: false, error: "events.dateInPast" })
    const ev = createEvent(db, RECEPTION, EVENT)
    expect(ev.ok && ev.value.title.en).toBe("Paddle Out") // EN falls back to BG
    expect(ev.ok && ev.value.status).toBe("open")
  })

  it("sign-up online pays in full, board rental adds to the price, one per client", () => {
    const ev = createEvent(db, MANAGER, EVENT)
    if (!ev.ok) throw new Error(ev.error)
    const s = signUp(db, client, { eventId: ev.value.id, clientId, bringOwnBoard: false, pay: "online" })
    expect(s.ok).toBe(true)
    if (!s.ok) return
    const pay = db.payments.find((p) => p.clientId === clientId)
    expect(pay?.amount).toBe(18)
    expect(pay?.method).toBe("online")
    expect(db.tab.find((e) => e.refId === s.value.id)?.source).toBe("event")
    expect(balanceOf(db, clientId).due).toBe(0)
    expect(signupPaid(db, s.value)).toBe(true)
    expect(boardsNeeded(db, ev.value.id)).toBe(1)
    expect(signUp(db, client, { eventId: ev.value.id, clientId, bringOwnBoard: true, pay: "online" })).toMatchObject({ ok: false, error: "events.alreadySignedUp" })
    expect(db.notifications.some((n) => n.subject === "email.eventSignup" && n.to === clientId)).toBe(true)
  })

  it("on-site payment goes on the tab unpaid; capacity is enforced", () => {
    const ev = createEvent(db, MANAGER, EVENT)
    if (!ev.ok) throw new Error(ev.error)
    const s = signUp(db, client, { eventId: ev.value.id, clientId, bringOwnBoard: true, pay: "onsite" })
    if (!s.ok) throw new Error(s.error)
    expect(balanceOf(db, clientId).due).toBe(10)
    expect(signupPaid(db, s.value)).toBe(false)
    const other = newClient(db, 1)
    expect(signUp(db, RECEPTION, { eventId: ev.value.id, clientId: other, bringOwnBoard: true, pay: "onsite" }).ok).toBe(true)
    expect(spotsLeft(db, ev.value)).toBe(0)
    const third = newClient(db, 2)
    expect(signUp(db, RECEPTION, { eventId: ev.value.id, clientId: third, bringOwnBoard: true, pay: "onsite" })).toMatchObject({ ok: false, error: "events.full" })
    expect(updateEvent(db, MANAGER, ev.value.id, { capacity: 1 })).toMatchObject({ ok: false, error: "events.capacityBelowSignups" })
    expect(updateEvent(db, MANAGER, ev.value.id, { capacity: 3 }).ok).toBe(true)
  })

  it("sign-up closes the day before for clients (demo clock)", () => {
    const ev = createEvent(db, MANAGER, EVENT)
    if (!ev.ok) throw new Error(ev.error)
    db.settings.demoNow = "2026-07-18T08:00"
    expect(signUp(db, client, { eventId: ev.value.id, clientId, bringOwnBoard: true, pay: "online" })).toMatchObject({ ok: false, error: "events.deadlinePassed" })
    expect(signUp(db, RECEPTION, { eventId: ev.value.id, clientId, bringOwnBoard: true, pay: "onsite" }).ok).toBe(true) // staff on the day
    db.settings.demoNow = "2026-07-19T08:00"
    const other = newClient(db, 3)
    expect(signUp(db, RECEPTION, { eventId: ev.value.id, clientId: other, bringOwnBoard: true, pay: "onsite" })).toMatchObject({ ok: false, error: "events.deadlinePassed" })
  })

  it("cancelling a sign-up: unpaid by the client, paid spot held (staff only)", () => {
    const ev = createEvent(db, MANAGER, EVENT)
    if (!ev.ok) throw new Error(ev.error)
    const s = signUp(db, client, { eventId: ev.value.id, clientId, bringOwnBoard: true, pay: "onsite" })
    if (!s.ok) throw new Error(s.error)
    expect(cancelSignup(db, client, s.value.id).ok).toBe(true)
    expect(balanceOf(db, clientId).due).toBe(0)
    const paid = signUp(db, client, { eventId: ev.value.id, clientId, bringOwnBoard: true, pay: "online" })
    if (!paid.ok) throw new Error(paid.error)
    expect(cancelSignup(db, client, paid.value.id)).toMatchObject({ ok: false, error: "events.paidHeld" })
    expect(cancelSignup(db, RECEPTION, paid.value.id).ok).toBe(true)
  })

  it("cancelling the event notifies every signed-up client and clears unpaid lines", () => {
    const ev = createEvent(db, MANAGER, EVENT)
    if (!ev.ok) throw new Error(ev.error)
    signUp(db, client, { eventId: ev.value.id, clientId, bringOwnBoard: false, pay: "onsite" })
    const other = newClient(db, 4)
    signUp(db, RECEPTION, { eventId: ev.value.id, clientId: other, bringOwnBoard: true, pay: "online" })
    expect(cancelEvent(db, RECEPTION, ev.value.id).ok).toBe(true)
    expect(db.notifications.filter((n) => n.subject === "email.eventCancelled").map((n) => n.to).sort()).toEqual([clientId, other].sort())
    expect(balanceOf(db, clientId).due).toBe(0)
    expect(signUp(db, client, { eventId: ev.value.id, clientId, bringOwnBoard: true, pay: "online" })).toMatchObject({ ok: false, error: "events.notOpen" })
    expect(cancelEvent(db, RECEPTION, ev.value.id)).toMatchObject({ ok: false, error: "events.cancelled" })
  })
})
