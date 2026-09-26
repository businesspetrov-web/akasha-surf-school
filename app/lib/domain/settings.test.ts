// app/lib/domain/settings.test.ts
// Manager-only settings with validation.
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import type { Actor } from "./core"
import {
  addExpenseCategory, addInstructor, addMenuItem, removeExpenseCategory, setCancelHours, setDemoNow, setFee, setLessonPrice,
  setOnlineBookingOpen, setPoolQty, setRentalPrice, setSeason, setShowTransferToClient, updateInstructor, updateMenuItem,
} from "./settings"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }

describe("settings", () => {
  let db: Db
  beforeEach(() => (db = emptyDb()))

  it("everything is manager-only", () => {
    expect(setOnlineBookingOpen(db, RECEPTION, false)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setPoolQty(db, RECEPTION, "perla-sup", 3)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setFee(db, RECEPTION, "instructorChoiceFee", 12)).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(setOnlineBookingOpen(db, MANAGER, false).ok).toBe(true)
    expect(db.settings.onlineBookingOpen).toBe(false)
    expect(setShowTransferToClient(db, MANAGER, false).ok).toBe(true)
    expect(db.settings.showTransferToClient).toBe(false)
  })

  it("season and cancellation window", () => {
    expect(setSeason(db, MANAGER, "2026-09-30", "2026-06-01")).toMatchObject({ ok: false, error: "settings.seasonOrder" })
    expect(setSeason(db, MANAGER, "2027-06-01", "2027-09-30").ok).toBe(true)
    expect(db.settings.season).toBe(2027)
    expect(setCancelHours(db, MANAGER, -1)).toMatchObject({ ok: false, error: "settings.cancelHoursInvalid" })
    expect(setCancelHours(db, MANAGER, 1.5)).toMatchObject({ ok: false })
    expect(setCancelHours(db, MANAGER, 48).ok).toBe(true)
  })

  it("prices are never negative", () => {
    const key = { sportId: "surf" as const, level: "beginner" as const, type: "individual" as const }
    expect(setLessonPrice(db, MANAGER, key, "single", -5)).toMatchObject({ ok: false, error: "settings.priceNegative" })
    expect(setLessonPrice(db, MANAGER, key, "single", 49.999).ok).toBe(true)
    expect(db.prices.find((p) => p.sportId === "surf" && p.level === "beginner" && p.type === "individual")!.single).toBe(50)
    const r = db.rentalPrices[0]!
    expect(setRentalPrice(db, MANAGER, r.kind, r.tier, "day", -1)).toMatchObject({ ok: false })
    expect(setRentalPrice(db, MANAGER, r.kind, r.tier, "hour", 21).ok).toBe(true)
    expect(r.hour).toBe(21)
    expect(setFee(db, MANAGER, "rentalInsuranceFee", -1)).toMatchObject({ ok: false, error: "settings.priceNegative" })
    expect(setFee(db, MANAGER, "coworkSeats", 2.5)).toMatchObject({ ok: false, error: "settings.qtyInvalid" })
    expect(setFee(db, MANAGER, "coworkSeats", 10).ok).toBe(true)
    expect(db.settings.coworkSeats).toBe(10)
  })

  it("inventory quantities are whole and ≥ 0", () => {
    expect(setPoolQty(db, MANAGER, "perla-sup", -1)).toMatchObject({ ok: false, error: "settings.qtyInvalid" })
    expect(setPoolQty(db, MANAGER, "nope", 1)).toMatchObject({ ok: false, error: "settings.poolNotFound" })
    expect(setPoolQty(db, MANAGER, "perla-sup", 0).ok).toBe(true)
  })

  it("instructors: add with bases and sports, deactivate", () => {
    expect(addInstructor(db, MANAGER, { name: " ", phone: "", baseIds: ["perla"], sports: ["surf"] })).toMatchObject({ ok: false, error: "settings.instructorNameRequired" })
    expect(addInstructor(db, MANAGER, { name: "Нов", phone: "", baseIds: [], sports: ["surf"] })).toMatchObject({ ok: false, error: "settings.instructorBaseRequired" })
    expect(addInstructor(db, MANAGER, { name: "Нов", phone: "", baseIds: ["perla"], sports: [] })).toMatchObject({ ok: false, error: "settings.instructorSportRequired" })
    const i = addInstructor(db, MANAGER, { name: "Нов Инструктор", phone: "+359 888 111 222", baseIds: ["perla"], sports: ["surf"] })
    if (!i.ok) throw new Error(i.error)
    expect(i.value.active).toBe(true)
    expect(updateInstructor(db, MANAGER, i.value.id, { active: false }).ok).toBe(true)
    expect(db.instructors.find((x) => x.id === i.value.id)!.active).toBe(false)
  })

  it("menu and expense categories", () => {
    const m = db.menu[0]!
    expect(updateMenuItem(db, MANAGER, m.id, { price: -2 })).toMatchObject({ ok: false })
    expect(updateMenuItem(db, MANAGER, m.id, { price: 3.2, active: false }).ok).toBe(true)
    expect(m.price).toBe(3.2)
    expect(addMenuItem(db, MANAGER, { category: "food", name: { bg: "Сандвич", en: "" }, price: 6 }).ok).toBe(true)
    expect(db.menu.at(-1)!.name.en).toBe("Сандвич")
    expect(addExpenseCategory(db, MANAGER, "гориво")).toMatchObject({ ok: false, error: "settings.categoryExists" })
    expect(addExpenseCategory(db, MANAGER, "Застраховки").ok).toBe(true)
    expect(removeExpenseCategory(db, MANAGER, "Застраховки").ok).toBe(true)
  })

  it("demo clock format", () => {
    expect(setDemoNow(db, MANAGER, "2026-07-15 10:00")).toMatchObject({ ok: false, error: "settings.clockInvalid" })
    expect(setDemoNow(db, MANAGER, "2026-07-16T10:00").ok).toBe(true)
  })
})
