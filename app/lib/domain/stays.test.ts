// app/lib/domain/stays.test.ts
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { createClient } from "./clients"
import { createLessonBooking } from "./bookings"
import { signWaiver } from "./clients"
import type { Actor } from "./core"
import { availabilityOn, createStay, deleteStay, inTown, inTownCounts, movements, needsLessons, removeAvailability, setAvailability, updateStay } from "./stays"

const REC: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const INS: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }

function setup(): { db: Db; a: string; b: string } {
  const db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  const a = createClient(db, { firstName: "Ана", lastName: "Тест", email: "a@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
  const b = createClient(db, { firstName: "Боби", lastName: "Тест", email: "b@example.com", phone: "+359888000222", birthDate: "1991-01-01" })
  if (!a.ok || !b.ok) throw new Error("setup")
  for (const id of [a.value.id, b.value.id]) signWaiver(db, REC, id, "bg")
  return { db, a: a.value.id, b: b.value.id }
}

describe("stays", () => {
  let db: Db, a: string, b: string
  beforeEach(() => ({ db, a, b } = setup()))

  it("validates dates, season and overlap", () => {
    expect(createStay(db, REC, { clientId: a, baseId: "perla", from: "2026-07-20", to: "2026-07-10", lessonsWanted: 2 }).ok).toBe(false)
    const out = createStay(db, REC, { clientId: a, baseId: "perla", from: "2026-10-02", to: "2026-10-05", lessonsWanted: 2 })
    expect(out.ok || out.error).toBe("stays.err.season")
    expect(createStay(db, REC, { clientId: a, baseId: "perla", from: "2026-07-10", to: "2026-07-20", lessonsWanted: 2 }).ok).toBe(true)
    const clash = createStay(db, REC, { clientId: a, baseId: null, from: "2026-07-20", to: "2026-07-25", lessonsWanted: 1 })
    expect(clash.ok || clash.error).toBe("stays.err.overlap")
    expect(createStay(db, REC, { clientId: a, baseId: null, from: "2026-07-21", to: "2026-07-25", lessonsWanted: 1 }).ok).toBe(true)
    expect(createStay(db, INS, { clientId: b, baseId: null, from: "2026-07-21", to: "2026-07-25", lessonsWanted: 1 }).ok).toBe(false)
  })

  it("availability must be inside a stay; editing the stay drops days outside it", () => {
    const s = createStay(db, REC, { clientId: a, baseId: "perla", from: "2026-07-14", to: "2026-07-18", lessonsWanted: 3 })
    if (!s.ok) throw new Error(s.error)
    expect(setAvailability(db, REC, { clientId: a, date: "2026-07-25", part: "all" }).ok).toBe(false)
    expect(setAvailability(db, REC, { clientId: a, date: "2026-07-17", part: "morning" }).ok).toBe(true)
    expect(setAvailability(db, REC, { clientId: a, date: "2026-07-17", part: "afternoon" }).ok).toBe(true)
    expect(db.availability).toHaveLength(1)
    expect(db.availability[0]!.part).toBe("afternoon")
    expect(updateStay(db, REC, s.value.id, { to: "2026-07-16" }).ok).toBe(true)
    expect(db.availability).toHaveLength(0)
    const av = setAvailability(db, REC, { clientId: a, date: "2026-07-15", part: "all" })
    expect(av.ok).toBe(true)
    if (av.ok) expect(removeAvailability(db, REC, av.value.id).ok).toBe(true)
    expect(deleteStay(db, REC, s.value.id).ok).toBe(true)
    expect(db.stays).toHaveLength(0)
  })

  it("no availability records = available every day of the stay; records restrict it", () => {
    createStay(db, REC, { clientId: a, baseId: "perla", from: "2026-07-14", to: "2026-07-18", lessonsWanted: 3 })
    expect(availabilityOn(db, a, "2026-07-16")).toEqual({ part: "all", explicit: false, note: "" })
    setAvailability(db, REC, { clientId: a, date: "2026-07-17", part: "morning" })
    expect(availabilityOn(db, a, "2026-07-16")).toBeNull()
    expect(availabilityOn(db, a, "2026-07-17")?.part).toBe("morning")
    expect(availabilityOn(db, a, "2026-07-20")).toBeNull()
  })

  it("needsLessons subtracts booked lessons within the stay and filters by base and availability", () => {
    createStay(db, REC, { clientId: a, baseId: "perla", from: "2026-07-14", to: "2026-07-18", lessonsWanted: 2 })
    createStay(db, REC, { clientId: b, baseId: "silistar", from: "2026-07-14", to: "2026-07-18", lessonsWanted: 2 })
    expect(inTown(db, "2026-07-15").length).toBe(2)
    expect(inTown(db, "2026-07-15", "perla").length).toBe(1)
    expect(needsLessons(db, "2026-07-15", "perla").map((x) => x.client.id)).toEqual([a])
    expect(needsLessons(db, "2026-07-15", "perla")[0]!.remaining).toBe(2)

    const bk = createLessonBooking(db, REC, { clientId: a, baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-16", start: "10:00", product: "single", instructorId: null, pay: "unpaid" })
    expect(bk.ok).toBe(true)
    expect(needsLessons(db, "2026-07-15", "perla")[0]!.remaining).toBe(1)
    createLessonBooking(db, REC, { clientId: a, baseId: "perla", sportId: "surf", level: "beginner", type: "individual", seats: 1, date: "2026-07-17", start: "10:00", product: "single", instructorId: null, pay: "unpaid" })
    expect(needsLessons(db, "2026-07-15", "perla")).toHaveLength(0)
  })

  it("movements and day counts", () => {
    createStay(db, REC, { clientId: a, baseId: "perla", from: "2026-07-16", to: "2026-07-20", lessonsWanted: 1 })
    createStay(db, REC, { clientId: b, baseId: null, from: "2026-07-10", to: "2026-07-17", lessonsWanted: 1 })
    const m = movements(db, "2026-07-15", 3)
    expect(m.map((x) => `${x.kind}:${x.date}`)).toEqual(["arrive:2026-07-16", "leave:2026-07-17"])
    expect(inTownCounts(db, "2026-07-15", 4).map((x) => x.count)).toEqual([1, 2, 2, 1])
  })
})
