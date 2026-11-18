// app/lib/domain/settings2.ts
// Release-2 manager settings: sports per base (duration, group size, lesson/rental, multisport,
// kids), payment methods, default language and time zone, instructor access and the default rental
// deposit. Every setter is manager-only, validates and returns a Result.
import type { BaseId, Db, Lang, Result, Settings, Sport, SportId } from "@/types/domain"
import { fail, isManager, money, ok, today, type Actor } from "./core"
import { ACCESS_KEYS, type AccessKey } from "./access"

function guard(actor: Actor): Result<true> {
  return isManager(actor) ? ok(true) : fail("common.forbidden")
}

// ---- Sports & levels -------------------------------------------------------------------------

export interface SportPatch {
  durationMin?: number
  groupMax?: number
  bases?: BaseId[]
  lesson?: boolean
  rental?: boolean
  multisport?: boolean
  kidsFriendly?: boolean
}

// Active bookings from today on for a sport (optionally only at one base / of one kind).
export function futureBookings(db: Db, sportId: SportId, opts: { baseId?: BaseId; kind?: "lesson" | "rental" } = {}): number {
  const from = today(db)
  return db.bookings.filter(
    (b) => b.sportId === sportId && b.status === "booked" && b.date >= from && (!opts.baseId || b.baseId === opts.baseId) && (!opts.kind || b.kind === opts.kind),
  ).length
}

export function updateSport(db: Db, actor: Actor, sportId: SportId, patch: SportPatch): Result<Sport> {
  const g = guard(actor)
  if (!g.ok) return g
  const sport = db.sports.find((s) => s.id === sportId)
  if (!sport) return fail("settings2.sportNotFound")

  if (patch.durationMin !== undefined) {
    const d = patch.durationMin
    if (!Number.isInteger(d) || d < 15 || d > 480 || d % 15 !== 0) return fail("settings2.durationInvalid")
  }
  if (patch.groupMax !== undefined) {
    const n = patch.groupMax
    if (!Number.isInteger(n) || n < 1 || n > 30) return fail("settings2.groupMaxInvalid")
  }
  if (patch.bases !== undefined) {
    const bases = [...new Set(patch.bases)]
    if (bases.length === 0) return fail("settings2.sportBaseRequired")
    if (bases.some((b) => !db.bases.some((x) => x.id === b))) return fail("settings2.sportBaseRequired")
    for (const removed of sport.bases.filter((b) => !bases.includes(b))) {
      const n = futureBookings(db, sportId, { baseId: removed })
      if (n > 0) return fail("settings2.sportHasFutureBookings", { count: n, base: removed })
    }
  }
  const lesson = patch.lesson ?? sport.lesson
  const rental = patch.rental ?? sport.rental
  if (!lesson && !rental) return fail("settings2.sportNeedsLessonOrRental")
  if (patch.lesson === false && sport.lesson) {
    const n = futureBookings(db, sportId, { kind: "lesson" })
    if (n > 0) return fail("settings2.sportHasFutureLessons", { count: n })
  }
  if (patch.rental === false && sport.rental) {
    const n = futureBookings(db, sportId, { kind: "rental" })
    if (n > 0) return fail("settings2.sportHasFutureRentals", { count: n })
  }
  if (rental && sport.equipment.length === 0) return fail("settings2.rentalNeedsEquipment")

  if (patch.durationMin !== undefined) sport.durationMin = patch.durationMin
  if (patch.groupMax !== undefined) sport.groupMax = patch.groupMax
  if (patch.bases !== undefined) sport.bases = db.bases.map((b) => b.id).filter((id) => patch.bases!.includes(id))
  sport.lesson = lesson
  sport.rental = rental
  if (patch.multisport !== undefined) sport.multisport = patch.multisport
  if (patch.kidsFriendly !== undefined) sport.kidsFriendly = patch.kidsFriendly
  return ok(sport)
}

// ---- Payment methods -------------------------------------------------------------------------

export type PaymentMethods = NonNullable<Settings["paymentMethods"]>
export type PaymentMethodKey = keyof PaymentMethods
export const PAYMENT_METHOD_KEYS: PaymentMethodKey[] = ["cash", "card", "applePay", "googlePay", "bankTransfer"]
// Online booking is paid in full upfront through the gateway: these are the methods that can do it.
export const ONLINE_METHOD_KEYS: PaymentMethodKey[] = ["card", "applePay", "googlePay"]

export function paymentMethodsOf(db: Db): PaymentMethods {
  return { cash: true, card: true, applePay: true, googlePay: true, bankTransfer: false, ...(db.settings.paymentMethods ?? {}) }
}

export function setPaymentMethod(db: Db, actor: Actor, key: PaymentMethodKey, on: boolean): Result<PaymentMethods> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!PAYMENT_METHOD_KEYS.includes(key)) return fail("settings2.methodUnknown")
  const next = { ...paymentMethodsOf(db), [key]: on }
  if (!PAYMENT_METHOD_KEYS.some((k) => next[k])) return fail("settings2.needOneMethod")
  if (db.settings.onlineBookingOpen && !ONLINE_METHOD_KEYS.some((k) => next[k])) return fail("settings2.needOnlineMethod")
  db.settings.paymentMethods = next
  return ok(next)
}

// ---- Language & time zone --------------------------------------------------------------------

export const TIME_ZONES = ["Europe/Sofia", "Europe/Athens", "Europe/Bucharest", "Europe/Istanbul", "UTC"] as const

export function setDefaultLang(db: Db, actor: Actor, lang: Lang): Result<Lang> {
  const g = guard(actor)
  if (!g.ok) return g
  if (lang !== "bg" && lang !== "en") return fail("settings2.langInvalid")
  db.settings.defaultLang = lang
  return ok(lang)
}

export function setTimeZone(db: Db, actor: Actor, tz: string): Result<string> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!(TIME_ZONES as readonly string[]).includes(tz)) return fail("settings2.timeZoneInvalid")
  db.settings.timeZone = tz
  return ok(tz)
}

// ---- Instructor access -----------------------------------------------------------------------

export type InstructorAccess = NonNullable<Settings["instructorAccess"]>

export function instructorAccessOf(db: Db): InstructorAccess {
  return { canMoveLessons: true, canTransfer: true, canSetLevels: true, seesOwnPaidStatus: true, canReportOutcome: true, ...(db.settings.instructorAccess ?? {}) }
}

export function setInstructorAccess(db: Db, actor: Actor, key: AccessKey, on: boolean): Result<InstructorAccess> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!ACCESS_KEYS.includes(key)) return fail("settings2.accessUnknown")
  const next = { ...instructorAccessOf(db), [key]: on }
  db.settings.instructorAccess = next
  return ok(next)
}

// ---- Rental deposit --------------------------------------------------------------------------

export function setRentalDeposit(db: Db, actor: Actor, amount: number): Result<number> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!Number.isFinite(amount) || amount < 0) return fail("settings.priceNegative")
  if (amount > 2000) return fail("settings2.depositTooLarge")
  db.settings.rentalDeposit = money(amount)
  return ok(db.settings.rentalDeposit)
}
