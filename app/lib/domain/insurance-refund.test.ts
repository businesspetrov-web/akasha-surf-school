// app/lib/domain/insurance-refund.test.ts
// Rental insurance is non-refundable: cancelling a rental in time credits the rental, not the insurance.
import { expect, it } from "vitest"
import { emptyDb } from "@/data/seed"
import { cancelBooking, createRental } from "./bookings"
import { createClient, signWaiver } from "./clients"
import { creditAvailable } from "./credits"

it("insurance is not returned as credit", () => {
  const db = emptyDb()
  db.settings.demoNow = "2026-07-15T09:30"
  const c = createClient(db, { firstName: "А", lastName: "Б", email: "ab@example.com", phone: "+359888000333", birthDate: "1990-01-01" })
  if (!c.ok) throw new Error(c.error)
  const actor = { role: "client" as const, id: c.value.id, name: "А" }
  signWaiver(db, actor, c.value.id, "bg")
  const r = createRental(db, actor, { clientId: c.value.id, baseId: "perla", sportId: "sup", level: "beginner", qty: 1, date: "2026-07-17", start: "10:00", mode: "hours", hours: 2, insurance: true, pay: "online" })
  if (!r.ok) throw new Error(r.error)
  expect(cancelBooking(db, actor, r.value.id).ok).toBe(true)
  expect(creditAvailable(db, c.value.id)).toBe(r.value.price)
})
