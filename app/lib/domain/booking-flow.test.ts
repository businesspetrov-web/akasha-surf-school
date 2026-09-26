// app/lib/domain/booking-flow.test.ts
// The client website's read-only helpers: booking window, packages, rental windows, account lists.
import { describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { cancelBooking, createLessonBooking, createRental, weatherAction } from "./bookings"
import { createClient, signWaiver } from "./clients"
import type { Actor } from "./core"
import {
  bookableDates,
  cardNumberValid,
  clientInbox,
  cvcValid,
  expiryValid,
  formatCardNumber,
  formatExpiry,
  fromPrice,
  lessonSportsAt,
  lessonTypeFor,
  maxRentalHours,
  packageExpiringSoon,
  pastBookings,
  rentalMaxQty,
  rentalQuote,
  rentalSportsAt,
  rentalStarts,
  selfChange,
  upcomingBookings,
  usablePackages,
} from "./booking-flow"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }

function setup(): { db: Db; actor: Actor; id: string } {
  const db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  const c = createClient(db, { firstName: "Тест", lastName: "Клиент", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  const actor: Actor = { role: "client", id: c.value.id, name: "Тест" }
  signWaiver(db, actor, c.value.id, "bg")
  return { db, actor, id: c.value.id }
}

function lesson(db: Db, actor: Actor, clientId: string, over: Partial<Parameters<typeof createLessonBooking>[2]> = {}) {
  const r = createLessonBooking(db, actor, {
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
    channel: "card",
    ...over,
  })
  if (!r.ok) throw new Error(r.error)
  return r.value
}

describe("booking window", () => {
  it("offers the next 14 days from the demo clock", () => {
    const { db } = setup()
    const d = bookableDates(db)
    expect(d).toHaveLength(14)
    expect(d[0]).toBe("2026-07-15")
    expect(d[13]).toBe("2026-07-28")
  })
  it("stops at the season end", () => {
    const { db } = setup()
    db.settings.demoNow = "2026-09-25T10:00"
    expect(bookableDates(db)).toEqual(["2026-09-25", "2026-09-26", "2026-09-27", "2026-09-28", "2026-09-29", "2026-09-30"])
  })
})

describe("catalogue", () => {
  it("lists only sports offered at the base", () => {
    const { db } = setup()
    expect(lessonSportsAt(db, "silistar").map((s) => s.id)).toEqual(["surf", "sup"])
    expect(rentalSportsAt(db, "silistar").map((s) => s.id)).toEqual(["surf", "sup", "kayak"])
    expect(lessonSportsAt(db, "perla").some((s) => s.id === "kayak")).toBe(false)
  })
  it("computes 'from' prices", () => {
    const { db } = setup()
    expect(fromPrice(db, "diving")).toBe(120)
    const surfMin = Math.min(...db.prices.filter((p) => p.sportId === "surf").map((p) => p.single))
    expect(fromPrice(db, "surf")).toBe(surfMin)
    expect(fromPrice(db, "kayak")).toBe(15)
  })
  it("3+ people is always a group, group-only sports stay group", () => {
    const { db } = setup()
    const surf = db.sports.find((s) => s.id === "surf")!
    const yoga = db.sports.find((s) => s.id === "yoga")!
    expect(lessonTypeFor(surf, "individual", 2)).toBe("individual")
    expect(lessonTypeFor(surf, "individual", 3)).toBe("group")
    expect(lessonTypeFor(yoga, "individual", 1)).toBe("group")
  })
})

describe("packages", () => {
  it("offers a bought package for the same sport/type and warns before it expires", () => {
    const { db, actor, id } = setup()
    const b = lesson(db, actor, id, { product: "pack4" })
    const pkgs = usablePackages(db, id, { sportId: "surf", type: "individual", date: "2026-07-18" })
    expect(pkgs).toHaveLength(1)
    expect(pkgs[0]!.id).toBe(b.packageId)
    expect(usablePackages(db, id, { sportId: "surf", type: "group" })).toHaveLength(0)
    expect(usablePackages(db, id, { sportId: "surf", type: "individual", date: "2026-07-30" })).toHaveLength(0)
    // valid 17–21.07; on the 19th it expires in 2 days
    expect(packageExpiringSoon(db, pkgs[0]!)).toBe(false)
    db.settings.demoNow = "2026-07-19T09:00"
    expect(packageExpiringSoon(db, pkgs[0]!)).toBe(true)
  })
})

describe("rentals", () => {
  it("offers only future starts and fixed rentals that end by closing", () => {
    const { db } = setup()
    const starts = rentalStarts(db, "perla", "2026-07-15")
    expect(starts[0]).toBe("10:00")
    expect(starts.at(-1)).toBe("18:00")
    expect(rentalStarts(db, "perla", "2026-07-16")[0]).toBe("09:00")
    expect(maxRentalHours(db, "perla", "16:00")).toBe(3)
  })
  it("quotes like createRental (rental + insurance per item)", () => {
    const { db, actor, id } = setup()
    const q = rentalQuote(db, { sportId: "windsurf", level: "beginner", qty: 2, mode: "hours", hours: 2, insurance: true })
    // (board 20 + sail 10) × 2h × 2 sets = 120, insurance 6 × 2 = 12
    expect(q).toEqual({ rental: 120, insurance: 12, total: 132 })
    const r = createRental(db, actor, { clientId: id, baseId: "perla", sportId: "windsurf", level: "beginner", qty: 2, date: "2026-07-16", start: "10:00", mode: "hours", hours: 2, insurance: true, pay: "online", channel: "card" })
    expect(r.ok).toBe(true)
    const paid = db.payments.filter((p) => p.clientId === id).reduce((s, p) => s + p.amount, 0)
    expect(paid).toBe(q.total)
  })
  it("knows how many sets are still free", () => {
    const { db, id } = setup()
    const q = { baseId: "silistar" as const, sportId: "kayak" as const, level: "beginner" as const, date: "2026-07-16", start: "10:00", durationMin: 60 }
    expect(rentalMaxQty(db, q)).toBe(4)
    createRental(db, RECEPTION, { clientId: id, baseId: "silistar", sportId: "kayak", level: "beginner", qty: 3, date: "2026-07-16", start: "10:00", mode: "hours", hours: 1, insurance: false, pay: "unpaid" })
    expect(rentalMaxQty(db, q)).toBe(1)
  })
})

describe("account", () => {
  it("splits upcoming and past, including the children's lessons", () => {
    const { db, actor, id } = setup()
    const kid = createClient(db, { firstName: "Дете", lastName: "Клиент", email: "", phone: "", birthDate: "2016-01-01", parentId: id })
    if (!kid.ok) throw new Error(kid.error)
    signWaiver(db, actor, kid.value.id, "bg")
    const mine = lesson(db, actor, id)
    const kids = lesson(db, actor, id, { start: "12:00", participants: [{ clientId: kid.value.id, name: "Дете Клиент", email: "", invited: false, registered: true }] })
    expect(upcomingBookings(db, id).map((b) => b.id)).toEqual([mine.id, kids.id])
    cancelBooking(db, actor, mine.id)
    expect(upcomingBookings(db, id).map((b) => b.id)).toEqual([kids.id])
    expect(pastBookings(db, id).map((b) => b.id)).toContain(mine.id)
  })
  it("self-change is free until 24h before, or when the weather unlocked it", () => {
    const { db, actor, id } = setup()
    const b = lesson(db, actor, id, { date: "2026-07-16", start: "11:00" })
    expect(selfChange(db, b).allowed).toBe(true)
    db.settings.demoNow = "2026-07-15T12:00"
    expect(selfChange(db, b).allowed).toBe(false)
    weatherAction(db, RECEPTION, b.sessionId!, "unlock_rebook")
    expect(selfChange(db, b)).toMatchObject({ allowed: true, unlocked: true })
  })
  it("the inbox holds the client's own e-mails only", () => {
    const { db, actor, id } = setup()
    lesson(db, actor, id)
    const inbox = clientInbox(db, db.clients.find((c) => c.id === id)!)
    expect(inbox.map((n) => n.subject)).toContain("email.bookingConfirmed")
    expect(inbox.every((n) => n.audience === "client")).toBe(true)
  })
})

describe("mock card form", () => {
  it("formats and validates card-like input", () => {
    expect(formatCardNumber("4111111111111111")).toBe("4111 1111 1111 1111")
    expect(cardNumberValid("4111 1111 1111 1111")).toBe(true)
    expect(cardNumberValid("4111 1111")).toBe(false)
    expect(formatExpiry("1228")).toBe("12/28")
    expect(expiryValid("12/28", "2026-07-15T09:30")).toBe(true)
    expect(expiryValid("06/26", "2026-07-15T09:30")).toBe(false)
    expect(expiryValid("13/28", "2026-07-15T09:30")).toBe(false)
    expect(cvcValid("123")).toBe(true)
    expect(cvcValid("12")).toBe(false)
  })
})
