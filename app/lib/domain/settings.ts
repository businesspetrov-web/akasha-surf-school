// app/lib/domain/settings.ts
// Manager-only settings: season and online booking, prices, fees, inventory, instructors, menu,
// client visibility, expense categories and the demo clock. Every setter validates (no negative
// prices, whole non-negative quantities…) and returns a Result like every other domain function.
import type { BaseId, Db, EquipKind, Instructor, Level, LessonType, MenuItem, PriceRow, RentalPrice, Result, Settings, SportId, Tier, L10n } from "@/types/domain"
import { uid } from "@/lib/ids"
import { fail, isManager, money, ok, type Actor } from "./core"
import { paymentMethodsOf } from "./settings2"

const DATE = /^\d{4}-\d{2}-\d{2}$/
const STAMP = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/

function guard(actor: Actor): Result<true> {
  return isManager(actor) ? ok(true) : fail("common.forbidden")
}

function price(n: number): Result<number> {
  if (!Number.isFinite(n) || n < 0) return fail("settings.priceNegative")
  if (n > 100000) return fail("settings.priceTooLarge")
  return ok(money(n))
}

function count(n: number): Result<number> {
  if (!Number.isInteger(n) || n < 0) return fail("settings.qtyInvalid")
  if (n > 10000) return fail("settings.qtyInvalid")
  return ok(n)
}

// ---- Season & online booking -------------------------------------------------------------------

export function setOnlineBookingOpen(db: Db, actor: Actor, open: boolean): Result<boolean> {
  const g = guard(actor)
  if (!g.ok) return g
  // Online booking needs at least one online payment method (Settings → Payments).
  const pm = paymentMethodsOf(db)
  if (open && !(pm.card || pm.applePay || pm.googlePay)) return fail("settings2.needOnlineMethod")
  db.settings.onlineBookingOpen = open
  return ok(open)
}

export function setSeason(db: Db, actor: Actor, start: string, end: string): Result<Settings> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!DATE.test(start) || !DATE.test(end)) return fail("settings.dateInvalid")
  if (end <= start) return fail("settings.seasonOrder")
  db.settings.seasonStart = start
  db.settings.seasonEnd = end
  db.settings.season = Number(start.slice(0, 4))
  return ok(db.settings)
}

export function setCancelHours(db: Db, actor: Actor, hours: number): Result<number> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!Number.isInteger(hours) || hours < 0 || hours > 168) return fail("settings.cancelHoursInvalid")
  db.settings.cancelHours = hours
  return ok(hours)
}

export function setShowTransferToClient(db: Db, actor: Actor, show: boolean): Result<boolean> {
  const g = guard(actor)
  if (!g.ok) return g
  db.settings.showTransferToClient = show
  return ok(show)
}

// ---- Prices ------------------------------------------------------------------------------------

export function setLessonPrice(
  db: Db,
  actor: Actor,
  key: { sportId: SportId; level: Level; type: LessonType },
  field: "single" | "pack4" | "pack7",
  value: number,
): Result<PriceRow> {
  const g = guard(actor)
  if (!g.ok) return g
  const row = db.prices.find((p) => p.sportId === key.sportId && p.level === key.level && p.type === key.type)
  if (!row) return fail("settings.priceRowNotFound")
  const v = price(value)
  if (!v.ok) return v
  row[field] = v.value
  return ok(row)
}

export function setRentalPrice(db: Db, actor: Actor, kind: EquipKind, tier: Tier, field: "hour" | "day", value: number): Result<RentalPrice> {
  const g = guard(actor)
  if (!g.ok) return g
  const row = db.rentalPrices.find((p) => p.kind === kind && p.tier === tier)
  if (!row) return fail("settings.priceRowNotFound")
  const v = price(value)
  if (!v.ok) return v
  row[field] = v.value
  return ok(row)
}

// ---- Fees (temporary values / open items from the interview) -----------------------------------

export type FeeField = "instructorChoiceFee" | "rentalInsuranceFee" | "coworkDayPrice" | "coworkPackPrice" | "coworkSeats"

export function setFee(db: Db, actor: Actor, field: FeeField, value: number): Result<number> {
  const g = guard(actor)
  if (!g.ok) return g
  const v = field === "coworkSeats" ? count(value) : price(value)
  if (!v.ok) return v
  db.settings[field] = v.value
  return ok(v.value)
}

// ---- Inventory ---------------------------------------------------------------------------------

export function setPoolQty(db: Db, actor: Actor, poolId: string, qty: number): Result<number> {
  const g = guard(actor)
  if (!g.ok) return g
  const pool = db.pools.find((p) => p.id === poolId)
  if (!pool) return fail("settings.poolNotFound")
  const v = count(qty)
  if (!v.ok) return v
  pool.qty = v.value
  return ok(v.value)
}

// ---- Instructors -------------------------------------------------------------------------------

export interface InstructorInput {
  name: string
  phone: string
  baseIds: BaseId[]
  sports: SportId[]
  color?: string
}

function validateInstructor(db: Db, i: InstructorInput): Result<true> {
  if (!i.name.trim()) return fail("settings.instructorNameRequired")
  if (i.baseIds.length === 0 || i.baseIds.some((b) => !db.bases.some((x) => x.id === b))) return fail("settings.instructorBaseRequired")
  if (i.sports.length === 0 || i.sports.some((s) => !db.sports.some((x) => x.id === s))) return fail("settings.instructorSportRequired")
  if (i.phone.trim() && !/^\+?[\d\s()-]{6,20}$/.test(i.phone.trim())) return fail("client.phoneInvalid")
  return ok(true)
}

const COLORS = ["#2bb3b1", "#6d5bd0", "#e0873a", "#d14d72", "#3a86e0", "#5aa845", "#c29b1f"]

export function addInstructor(db: Db, actor: Actor, input: InstructorInput): Result<Instructor> {
  const g = guard(actor)
  if (!g.ok) return g
  const v = validateInstructor(db, input)
  if (!v.ok) return v
  const ins: Instructor = {
    id: uid("ins"),
    name: input.name.trim(),
    phone: input.phone.trim(),
    baseIds: [...input.baseIds],
    sports: [...input.sports],
    color: input.color ?? COLORS[db.instructors.length % COLORS.length]!,
    active: true,
  }
  db.instructors.push(ins)
  return ok(ins)
}

export function updateInstructor(db: Db, actor: Actor, id: string, patch: Partial<InstructorInput> & { active?: boolean }): Result<Instructor> {
  const g = guard(actor)
  if (!g.ok) return g
  const ins = db.instructors.find((i) => i.id === id)
  if (!ins) return fail("session.noSuchInstructor")
  const next: InstructorInput = {
    name: patch.name ?? ins.name,
    phone: patch.phone ?? ins.phone,
    baseIds: patch.baseIds ?? ins.baseIds,
    sports: patch.sports ?? ins.sports,
  }
  const v = validateInstructor(db, next)
  if (!v.ok) return v
  ins.name = next.name.trim()
  ins.phone = next.phone.trim()
  ins.baseIds = [...next.baseIds]
  ins.sports = [...next.sports]
  if (patch.color) ins.color = patch.color
  if (patch.active !== undefined) ins.active = patch.active
  return ok(ins)
}

// ---- Café menu ---------------------------------------------------------------------------------

export function updateMenuItem(db: Db, actor: Actor, id: string, patch: { price?: number; active?: boolean; name?: L10n }): Result<MenuItem> {
  const g = guard(actor)
  if (!g.ok) return g
  const item = db.menu.find((m) => m.id === id)
  if (!item) return fail("settings.menuItemNotFound")
  if (patch.price !== undefined) {
    const v = price(patch.price)
    if (!v.ok) return v
    item.price = v.value
  }
  if (patch.name) {
    if (!patch.name.bg.trim()) return fail("settings.menuNameRequired")
    item.name = { bg: patch.name.bg.trim(), en: patch.name.en.trim() || patch.name.bg.trim() }
  }
  if (patch.active !== undefined) item.active = patch.active
  return ok(item)
}

export function addMenuItem(db: Db, actor: Actor, input: { category: MenuItem["category"]; name: L10n; price: number }): Result<MenuItem> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!input.name.bg.trim()) return fail("settings.menuNameRequired")
  if (!["coffee", "soft", "food", "bar"].includes(input.category)) return fail("settings.menuCategoryInvalid")
  const v = price(input.price)
  if (!v.ok) return v
  const item: MenuItem = { id: uid("m"), category: input.category, name: { bg: input.name.bg.trim(), en: input.name.en.trim() || input.name.bg.trim() }, price: v.value, active: true }
  db.menu.push(item)
  return ok(item)
}

// ---- Expense categories ------------------------------------------------------------------------

export function addExpenseCategory(db: Db, actor: Actor, name: string): Result<string[]> {
  const g = guard(actor)
  if (!g.ok) return g
  const n = name.trim()
  if (!n) return fail("settings.categoryRequired")
  if (db.settings.expenseCategories.some((c) => c.toLowerCase() === n.toLowerCase())) return fail("settings.categoryExists")
  db.settings.expenseCategories.push(n)
  return ok(db.settings.expenseCategories)
}

// Existing expenses keep their category text; it just is no longer offered for new entries.
export function removeExpenseCategory(db: Db, actor: Actor, name: string): Result<string[]> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!db.settings.expenseCategories.includes(name)) return fail("settings.categoryNotFound")
  if (db.settings.expenseCategories.length <= 1) return fail("settings.categoryLast")
  db.settings.expenseCategories = db.settings.expenseCategories.filter((c) => c !== name)
  return ok(db.settings.expenseCategories)
}

// ---- Demo clock --------------------------------------------------------------------------------

export function setDemoNow(db: Db, actor: Actor, now: string): Result<string> {
  const g = guard(actor)
  if (!g.ok) return g
  if (!STAMP.test(now)) return fail("settings.clockInvalid")
  db.settings.demoNow = now
  return ok(now)
}
