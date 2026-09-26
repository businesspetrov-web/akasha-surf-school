// app/lib/domain/domain.test.ts
// The acceptance criteria of the interview, as executable checks.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { buildSeed, DEMO_CLIENT_ID, emptyDb } from "@/data/seed"
import { equipmentUsed, findSlots, sessionSpan } from "./availability"
import { cancelBooking, createLessonBooking, createRental, markNoShow, moveBooking, returnRental, transferSession, weatherAction } from "./bookings"
import { createClient, gdprDelete, signWaiver } from "./clients"
import { creditAvailable } from "./credits"
import { balanceOf, payBalance, sell, turnover } from "./tab"
import { lessonQuote } from "./pricing"
import type { Actor } from "./core"
import { overlaps } from "@/lib/time"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }

function freshDb(): { db: Db; client: Actor; clientId: string } {
  const db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  const c = createClient(db, { firstName: "Тест", lastName: "Клиент", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  const client: Actor = { role: "client", id: c.value.id, name: "Тест" }
  signWaiver(db, client, c.value.id, "bg")
  return { db, client, clientId: c.value.id }
}

function book(db: Db, actor: Actor, clientId: string, over: Partial<Parameters<typeof createLessonBooking>[2]> = {}) {
  return createLessonBooking(db, actor, {
    clientId,
    baseId: "perla",
    sportId: "surf",
    level: "beginner",
    type: "individual",
    seats: 1,
    date: "2026-07-17",
    start: "10:00",
    product: "single",
    instructorId: null,
    pay: "online",
    ...over,
  })
}

describe("booking end-to-end", () => {
  let db: Db, client: Actor, clientId: string
  beforeEach(() => ({ db, client, clientId } = freshDb()))

  it("books, pays online in full, confirms by e-mail", () => {
    const res = book(db, client, clientId)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.value.paidBy).toBe("online")
    expect(balanceOf(db, clientId).due).toBe(0)
    expect(balanceOf(db, clientId).paid).toBe(res.value.price)
    expect(db.notifications.some((n) => n.subject === "email.bookingConfirmed" && n.to === clientId)).toBe(true)
  })

  it("never double-books an instructor or a board", () => {
    // 3 surf instructors at Perla (Ива, Мартин, Борислав) + Нина → 4 individual lessons at 10:00, the 5th fails
    const results = Array.from({ length: 6 }, () => book(db, client, clientId))
    const okCount = results.filter((r) => r.ok).length
    expect(okCount).toBe(4)
    expect(results.at(-1)).toMatchObject({ ok: false, error: "avail.noInstructor" })
    const s10 = db.sessions.filter((s) => s.date === "2026-07-17" && s.start === "10:00")
    expect(new Set(s10.map((s) => s.instructorId)).size).toBe(s10.length)
  })

  it("equipment is the second constraint: rentals and lessons share one pool", () => {
    // 10 beginner surf boards at Perla; rent 9 of them for 10:00-12:00
    const r = createRental(db, RECEPTION, { clientId, baseId: "perla", sportId: "surf", level: "beginner", qty: 9, date: "2026-07-17", start: "10:00", mode: "hours", hours: 2, insurance: false, pay: "cash" })
    expect(r.ok).toBe(true)
    expect(book(db, client, clientId).ok).toBe(true) // board #10
    const second = book(db, client, clientId)
    expect(second).toMatchObject({ ok: false, error: "avail.noEquipment" })
    expect(equipmentUsed(db, "perla-surf-beg", "2026-07-17", 600, 660)).toBe(10)
  })

  it("group bookings join the existing session until it is full", () => {
    const a = book(db, client, clientId, { type: "group", seats: 4 })
    const b = book(db, client, clientId, { type: "group", seats: 2 })
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    expect(b.value.sessionId).toBe(a.value.sessionId)
    const c = book(db, client, clientId, { type: "group", seats: 1 })
    expect(c.ok && c.value.sessionId !== a.value.sessionId).toBe(true) // 6 max → a new group with another instructor
  })

  it("client moves and cancels until 24h before; later only through the manager", () => {
    const res = book(db, client, clientId)
    if (!res.ok) throw new Error(res.error)
    expect(moveBooking(db, client, res.value.id, { date: "2026-07-18", start: "12:00" }).ok).toBe(true)
    db.settings.demoNow = "2026-07-17T13:00" // 23h before 18.07 12:00
    expect(cancelBooking(db, client, res.value.id)).toMatchObject({ ok: false, error: "cancel.tooLateClient" })
    expect(cancelBooking(db, RECEPTION, res.value.id)).toMatchObject({ ok: false, error: "cancel.managerOnly" })
    expect(cancelBooking(db, MANAGER, res.value.id, { credit: 10 }).ok).toBe(true)
    expect(creditAvailable(db, clientId)).toBe(10)
  })

  it("cancelling in time gives a credit valid until the season end, usable on the next booking", () => {
    const res = book(db, client, clientId)
    if (!res.ok) throw new Error(res.error)
    expect(cancelBooking(db, client, res.value.id).ok).toBe(true)
    expect(creditAvailable(db, clientId)).toBe(res.value.price)
    expect(db.credits[0]!.expiresOn).toBe("2026-09-30")
    const again = book(db, client, clientId, { useCredit: true })
    expect(again.ok && again.value.paidBy).toBe("credit")
    expect(creditAvailable(db, clientId)).toBe(0)
    db.settings.demoNow = "2026-10-01T10:00"
    expect(creditAvailable(db, clientId)).toBe(0)
  })

  it("a package is paid once; next hours cost nothing and expire with the package", () => {
    const first = book(db, client, clientId, { product: "pack4" })
    if (!first.ok) throw new Error(first.error)
    const pkg = db.packages[0]!
    expect(pkg.hours).toBe(4)
    expect(pkg.validUntil).toBe("2026-07-21")
    const next = book(db, client, clientId, { date: "2026-07-18", packageId: pkg.id })
    expect(next.ok && next.value.paidBy).toBe("package")
    expect(pkg.usedHours).toBe(2)
    expect(book(db, client, clientId, { date: "2026-07-22", packageId: pkg.id })).toMatchObject({ ok: false, error: "pkg.expired" })
  })

  it("a chosen instructor costs +€10 and waits for the team's confirmation", () => {
    const q = lessonQuote(db, { sportId: "surf", level: "beginner", type: "individual", product: "single", seats: 1, instructorChosen: true })
    const res = book(db, client, clientId, { instructorId: "ins-bobi" })
    expect(res.ok && res.value.price).toBe(q.total)
    expect(q.instructorFee).toBe(10)
    expect(res.ok && res.value.instructorConfirmed).toBe(false)
  })

  it("no-show loses the hour and counts on the profile", () => {
    const res = book(db, client, clientId)
    if (!res.ok) throw new Error(res.error)
    markNoShow(db, RECEPTION, res.value.id)
    expect(db.clients.find((c) => c.id === clientId)!.noShows).toBe(1)
    expect(creditAvailable(db, clientId)).toBe(0)
  })

  it("waiver is required before the first online booking", () => {
    const c = createClient(db, { firstName: "Без", lastName: "Декларация", email: "x@example.com", phone: "+359888000222", birthDate: "1992-02-02" })
    if (!c.ok) throw new Error(c.error)
    expect(book(db, { role: "client", id: c.value.id, name: "x" }, c.value.id)).toMatchObject({ ok: false, error: "waiver.missing" })
  })

  it("online bookings can be closed by the manager and are limited to the season", () => {
    db.settings.onlineBookingOpen = false
    expect(book(db, client, clientId)).toMatchObject({ ok: false, error: "book.onlineClosed" })
    db.settings.onlineBookingOpen = true
    expect(book(db, client, clientId, { date: "2026-10-02" })).toMatchObject({ ok: false, error: "book.outOfSeason" })
    expect(book(db, RECEPTION, clientId, { date: "2026-10-02", pay: "unpaid" }).ok).toBe(true)
  })

  it("weather: cancel with full credit, or unlock self-rebooking inside 24h", () => {
    const res = book(db, client, clientId, { date: "2026-07-15", start: "15:00" })
    if (!res.ok) throw new Error(res.error)
    expect(moveBooking(db, client, res.value.id, { date: "2026-07-16", start: "15:00" })).toMatchObject({ ok: false })
    weatherAction(db, RECEPTION, res.value.sessionId!, "unlock_rebook")
    expect(moveBooking(db, client, res.value.id, { date: "2026-07-16", start: "15:00" }).ok).toBe(true)
    const other = book(db, client, clientId, { date: "2026-07-16", start: "17:00" })
    if (!other.ok) throw new Error(other.error)
    weatherAction(db, RECEPTION, other.value.sessionId!, "cancel_credit")
    expect(creditAvailable(db, clientId)).toBe(other.value.price)
  })

  it("transfer to a colleague notifies him; a busy colleague is refused", () => {
    const a = book(db, client, clientId, { instructorId: "ins-iva" })
    const b = book(db, client, clientId, { instructorId: "ins-bobi" })
    if (!a.ok || !b.ok) throw new Error("setup")
    expect(transferSession(db, RECEPTION, a.value.sessionId!, "ins-bobi")).toMatchObject({ ok: false, error: "avail.instructorBusy" })
    expect(transferSession(db, RECEPTION, a.value.sessionId!, "ins-martin").ok).toBe(true)
    expect(db.notifications.some((n) => n.audience === "instructor" && n.to === "ins-martin")).toBe(true)
  })
})

describe("tab and money", () => {
  let db: Db, client: Actor, clientId: string
  beforeEach(() => ({ db, client, clientId } = freshDb()))

  it("one tab for everything; pay the rest at once; anonymous quick sales pay on the spot", () => {
    book(db, RECEPTION, clientId, { pay: "unpaid" })
    sell(db, RECEPTION, { clientId, baseId: "perla", lines: [{ itemId: "m-cappuccino", qty: 2 }], payNowCash: false })
    expect(sell(db, RECEPTION, { clientId: null, baseId: "perla", lines: [{ itemId: "m-water", qty: 1 }], payNowCash: false })).toMatchObject({ ok: false })
    sell(db, RECEPTION, { clientId: null, baseId: "perla", lines: [{ itemId: "m-water", qty: 1 }], payNowCash: true })
    const due = balanceOf(db, clientId).due
    expect(due).toBeGreaterThan(6)
    expect(payBalance(db, client, clientId, "cash", "perla")).toMatchObject({ ok: false, error: "tab.cashStaffOnly" })
    expect(payBalance(db, RECEPTION, clientId, "cash", "perla").ok).toBe(true)
    expect(balanceOf(db, clientId).due).toBe(0)
    const t = turnover(db, "perla", "2026-07-15")
    expect(t.cash).toBe(due + 1.5)
    expect(t.bySource.cafe).toBe(7.5)
  })

  it("open rental is charged per started hour on return", () => {
    const r = createRental(db, RECEPTION, { clientId, baseId: "perla", sportId: "sup", level: "beginner", qty: 1, date: "2026-07-15", start: "09:30", mode: "open", hours: 0, insurance: true, pay: "unpaid" })
    if (!r.ok) throw new Error(r.error)
    db.settings.demoNow = "2026-07-15T11:05" // 95 min → 2 started hours
    returnRental(db, RECEPTION, r.value.id)
    expect(r.value.price).toBe(30)
    expect(balanceOf(db, clientId).due).toBe(30 + 6)
    expect(createRental(db, client, { clientId, baseId: "perla", sportId: "sup", level: "beginner", qty: 1, date: "2026-07-16", start: "10:00", mode: "open", hours: 0, insurance: false, pay: "online" })).toMatchObject({ ok: false, error: "rent.openOnSiteOnly" })
  })

  it("GDPR: deleted at once without debt; with debt only by the manager", () => {
    book(db, RECEPTION, clientId, { pay: "unpaid" })
    expect(gdprDelete(db, client, clientId)).toMatchObject({ ok: false, error: "gdpr.hasDebt" })
    expect(gdprDelete(db, MANAGER, clientId).ok).toBe(true)
    expect(db.waivers.some((w) => w.clientId === clientId)).toBe(true) // waivers are kept
  })
})

describe("demo seed", () => {
  const db = buildSeed()

  it("builds a lively day", () => {
    expect(db.sessions.filter((s) => s.date === "2026-07-15").length).toBeGreaterThan(10)
    expect(db.bookings.some((b) => b.clientId === DEMO_CLIENT_ID && b.date >= "2026-07-15")).toBe(true)
  })

  it("contains no instructor double booking", () => {
    const live = db.sessions.filter((s) => s.status !== "cancelled")
    for (const a of live)
      for (const b of live)
        if (a.id < b.id && a.instructorId === b.instructorId && a.date === b.date) {
          expect(overlaps(...sessionSpan(a), ...sessionSpan(b))).toBe(false)
        }
  })

  it("never over-uses a pool", () => {
    for (const pool of db.pools)
      for (const date of [...new Set(db.bookings.map((b) => b.date))])
        for (let m = 540; m < 1140; m += 30) expect(equipmentUsed(db, pool.id, date, m, m + 30)).toBeLessThanOrEqual(pool.qty)
  })

  it("shows free slots to clients", () => {
    const slots = findSlots(db, { baseId: "perla", sportId: "surf", level: "beginner", type: "group", seats: 1, date: "2026-07-16" })
    expect(slots.some((s) => s.available)).toBe(true)
  })
})
