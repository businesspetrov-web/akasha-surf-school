// app/lib/domain/settings2.test.ts
// Release-2 settings: validated, manager-only setters.
import { beforeEach, describe, expect, it } from "vitest"
import type { Booking, Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import {
  instructorAccessOf, paymentMethodsOf, setDefaultLang, setInstructorAccess, setPaymentMethod, setRentalDeposit, setTimeZone, updateSport,
} from "./settings2"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }

function futureBooking(db: Db, p: Partial<Booking>): void {
  db.bookings.push({
    id: `b${db.bookings.length}`, code: "AK-1", kind: "lesson", baseId: "silistar", sportId: "surf", level: "beginner", sessionId: null, clientId: "c1", participants: [], seats: 1,
    date: "2026-07-20", start: "10:00", durationMin: 60, equipment: [], price: 50, paidBy: "online", packageId: null, instructorChosen: false, instructorConfirmed: false,
    insurance: false, status: "booked", source: "online", createdAt: "2026-07-01T10:00:00", createdBy: "c1", cancelledAt: null, returnedAt: null, ...p,
  })
}

describe("settings2", () => {
  let db: Db
  beforeEach(() => (db = emptyDb()))

  it("is manager-only", () => {
    expect(updateSport(db, RECEPTION, "surf", { groupMax: 5 })).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setPaymentMethod(db, RECEPTION, "cash", false)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setDefaultLang(db, RECEPTION, "en")).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setTimeZone(db, RECEPTION, "UTC")).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setInstructorAccess(db, RECEPTION, "canTransfer", false)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setRentalDeposit(db, RECEPTION, 30)).toMatchObject({ ok: false, error: "common.forbidden" })
  })

  it("sports: validated duration, group size and flags", () => {
    expect(updateSport(db, MANAGER, "surf", { durationMin: 50 })).toMatchObject({ ok: false, error: "settings2.durationInvalid" })
    expect(updateSport(db, MANAGER, "surf", { durationMin: 0 })).toMatchObject({ ok: false, error: "settings2.durationInvalid" })
    expect(updateSport(db, MANAGER, "surf", { groupMax: 0 })).toMatchObject({ ok: false, error: "settings2.groupMaxInvalid" })
    expect(updateSport(db, MANAGER, "surf", { groupMax: 2.5 })).toMatchObject({ ok: false, error: "settings2.groupMaxInvalid" })
    expect(updateSport(db, MANAGER, "surf", { bases: [] })).toMatchObject({ ok: false, error: "settings2.sportBaseRequired" })
    expect(updateSport(db, MANAGER, "kayak", { rental: false })).toMatchObject({ ok: false, error: "settings2.sportNeedsLessonOrRental" })
    expect(updateSport(db, MANAGER, "yoga", { rental: true })).toMatchObject({ ok: false, error: "settings2.rentalNeedsEquipment" })
    const r = updateSport(db, MANAGER, "surf", { durationMin: 90, groupMax: 5, multisport: false, kidsFriendly: false })
    expect(r.ok).toBe(true)
    const surf = db.sports.find((s) => s.id === "surf")!
    expect([surf.durationMin, surf.groupMax, surf.multisport, surf.kidsFriendly]).toEqual([90, 5, false, false])
  })

  it("refuses disabling a sport at a base with future bookings and returns the count", () => {
    futureBooking(db, {})
    futureBooking(db, {})
    futureBooking(db, { date: "2026-07-01" }) // past — does not block
    futureBooking(db, { status: "cancelled" })
    expect(updateSport(db, MANAGER, "surf", { bases: ["perla"] })).toMatchObject({ ok: false, error: "settings2.sportHasFutureBookings", params: { count: 2, base: "silistar" } })
    db.bookings = []
    expect(updateSport(db, MANAGER, "surf", { bases: ["perla"] }).ok).toBe(true)
    expect(db.sports.find((s) => s.id === "surf")!.bases).toEqual(["perla"])
    expect(updateSport(db, MANAGER, "surf", { bases: ["silistar", "perla"] }).ok).toBe(true)
    expect(db.sports.find((s) => s.id === "surf")!.bases).toEqual(["perla", "silistar"])
  })

  it("refuses switching lessons/rentals off with future bookings", () => {
    futureBooking(db, { sportId: "sup", baseId: "perla" })
    expect(updateSport(db, MANAGER, "sup", { lesson: false })).toMatchObject({ ok: false, error: "settings2.sportHasFutureLessons", params: { count: 1 } })
    futureBooking(db, { sportId: "sup", baseId: "perla", kind: "rental" })
    expect(updateSport(db, MANAGER, "sup", { rental: false })).toMatchObject({ ok: false, error: "settings2.sportHasFutureRentals", params: { count: 1 } })
  })

  it("payment methods: one online method stays on while online booking is open", () => {
    expect(paymentMethodsOf(db).card).toBe(true)
    expect(setPaymentMethod(db, MANAGER, "card", false).ok).toBe(true)
    expect(setPaymentMethod(db, MANAGER, "applePay", false).ok).toBe(true)
    expect(setPaymentMethod(db, MANAGER, "googlePay", false)).toMatchObject({ ok: false, error: "settings2.needOnlineMethod" })
    db.settings.onlineBookingOpen = false
    expect(setPaymentMethod(db, MANAGER, "googlePay", false).ok).toBe(true)
    expect(setPaymentMethod(db, MANAGER, "cash", false)).toMatchObject({ ok: false, error: "settings2.needOneMethod" })
    expect(setPaymentMethod(db, MANAGER, "bankTransfer", true).ok).toBe(true)
    expect(setPaymentMethod(db, MANAGER, "cash", false).ok).toBe(true)
    expect(db.settings.paymentMethods).toEqual({ cash: false, card: false, applePay: false, googlePay: false, bankTransfer: true })
  })

  it("payment methods default to all online on when unset", () => {
    delete db.settings.paymentMethods
    expect(paymentMethodsOf(db)).toMatchObject({ cash: true, card: true, applePay: true, googlePay: true })
  })

  it("language and time zone", () => {
    expect(setDefaultLang(db, MANAGER, "de" as never)).toMatchObject({ ok: false, error: "settings2.langInvalid" })
    expect(setDefaultLang(db, MANAGER, "en").ok).toBe(true)
    expect(db.settings.defaultLang).toBe("en")
    expect(setTimeZone(db, MANAGER, "America/New_York")).toMatchObject({ ok: false, error: "settings2.timeZoneInvalid" })
    expect(setTimeZone(db, MANAGER, "Europe/Athens").ok).toBe(true)
    expect(db.settings.timeZone).toBe("Europe/Athens")
  })

  it("instructor access and rental deposit", () => {
    delete db.settings.instructorAccess
    expect(instructorAccessOf(db).canTransfer).toBe(true)
    expect(setInstructorAccess(db, MANAGER, "canTransfer", false).ok).toBe(true)
    expect(db.settings.instructorAccess).toMatchObject({ canTransfer: false, canMoveLessons: true })
    expect(setInstructorAccess(db, MANAGER, "nope" as never, false)).toMatchObject({ ok: false, error: "settings2.accessUnknown" })
    expect(setRentalDeposit(db, MANAGER, -1)).toMatchObject({ ok: false, error: "settings.priceNegative" })
    expect(setRentalDeposit(db, MANAGER, 5000)).toMatchObject({ ok: false, error: "settings2.depositTooLarge" })
    expect(setRentalDeposit(db, MANAGER, 40.004).ok).toBe(true)
    expect(db.settings.rentalDeposit).toBe(40)
  })
})
