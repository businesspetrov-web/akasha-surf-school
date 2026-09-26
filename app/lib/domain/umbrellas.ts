// app/lib/domain/umbrellas.ts
// Umbrellas & sunbeds (Perla only): 10 sets + 3 shades, full day only. Reserved online or by phone
// WITHOUT prepayment and paid on site. A reservation is held until `umbrellaHoldMinutes` after the
// reserved arrival time, then the spot is released; reception can extend the hold by hand.
import type { Db, Result, UmbrellaReservation, UmbrellaSpot } from "@/types/domain"
import { uid } from "@/lib/ids"
import { fromMin, toMin } from "@/lib/time"
import { baseOf, canHandleMoney, clientName, clientOf, fail, inSeason, isStaff, nowHm, ok, today, type Actor } from "./core"
import { addTabEntry, isParentOf, recordPayment } from "./tab"

// A visitor of the public site who is not logged in.
export const GUEST: Actor = { role: "client", id: "guest", name: "guest" }

export type SpotState = "free" | "reserved" | "late" | "occupied" | "paid"

const ACTIVE: UmbrellaReservation["status"][] = ["reserved", "occupied"]

export function spotOf(db: Db, spotId: string): UmbrellaSpot | undefined {
  return db.spots.find((s) => s.id === spotId)
}

// Until when a reserved spot waits for its guest ("HH:MM").
export function holdUntil(db: Db, r: UmbrellaReservation): string {
  if (r.extendedUntil) return r.extendedUntil
  return fromMin(Math.min(toMin(r.arriveBy) + db.settings.umbrellaHoldMinutes, 24 * 60 - 1))
}

// A "reserved" reservation whose hold has run out on the demo clock (not yet marked released).
export function holdExpired(db: Db, r: UmbrellaReservation): boolean {
  if (r.status !== "reserved") return false
  const now = today(db)
  if (r.date < now) return true
  if (r.date > now) return false
  return toMin(nowHm(db)) > toMin(holdUntil(db, r))
}

// The live reservation of a spot on a date (a reservation whose hold ran out does not count).
export function activeReservation(db: Db, spotId: string, date: string): UmbrellaReservation | undefined {
  return db.umbrellaReservations.find((r) => r.spotId === spotId && r.date === date && ACTIVE.includes(r.status) && !holdExpired(db, r))
}

export function spotState(db: Db, spotId: string, date: string): SpotState {
  const r = activeReservation(db, spotId, date)
  if (!r) return "free"
  if (r.paid) return "paid"
  if (r.status === "occupied") return "occupied"
  // Reserved: past the arrival time on the reservation day = waiting for a late guest.
  if (r.date === today(db) && toMin(nowHm(db)) > toMin(r.arriveBy)) return "late"
  return "reserved"
}

// Marks every reservation whose hold ran out as released (called when a page is viewed, so the
// status reflects the demo clock). Returns the released reservations.
export function releaseExpired(db: Db): UmbrellaReservation[] {
  const out: UmbrellaReservation[] = []
  for (const r of db.umbrellaReservations) {
    if (holdExpired(db, r)) {
      r.status = "released"
      out.push(r)
    }
  }
  return out
}

export interface ReserveInput {
  spotId: string
  date: string
  clientId: string | null
  name: string
  phone: string
  arriveBy: string // "HH:MM"
  source?: UmbrellaReservation["source"]
}

const PHONE_RE = /^\+?[\d\s()-]{6,}$/

export function reserveSpot(db: Db, actor: Actor, input: ReserveInput): Result<UmbrellaReservation> {
  if (actor.role === "instructor") return fail("common.forbidden")
  const spot = spotOf(db, input.spotId)
  if (!spot) return fail("umb.spotNotFound")
  const staff = isStaff(actor)

  if (input.clientId) {
    if (!clientOf(db, input.clientId)) return fail("client.notFound")
    if (!staff && actor.id !== input.clientId && !isParentOf(db, actor.id, input.clientId)) return fail("common.forbidden")
  }
  const name = input.name.trim() || (input.clientId ? clientName(db, input.clientId) : "")
  const phone = input.phone.trim()
  if (name.length < 2) return fail("umb.nameRequired")
  if (!staff && !PHONE_RE.test(phone)) return fail("umb.phoneRequired")
  if (phone && !PHONE_RE.test(phone)) return fail("client.phoneInvalid")

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return fail("umb.dateInvalid")
  if (!inSeason(db, input.date)) return fail("umb.outOfSeason")
  if (input.date < today(db)) return fail("umb.past")
  const base = baseOf(db, spot.baseId)
  if (!/^\d{2}:\d{2}$/.test(input.arriveBy)) return fail("umb.arriveInvalid")
  const arrive = toMin(input.arriveBy)
  if (arrive < toMin(base.open) - 120 || arrive >= toMin(base.close)) return fail("umb.arriveOutside", { open: base.open, close: base.close })
  if (!staff && input.date === today(db) && arrive < toMin(nowHm(db))) return fail("umb.arrivePast")

  releaseExpired(db)
  if (activeReservation(db, spot.id, input.date)) return fail("umb.taken", { n: spot.number })

  const r: UmbrellaReservation = {
    id: uid("ur"),
    spotId: spot.id,
    date: input.date,
    clientId: input.clientId,
    name,
    phone,
    arriveBy: input.arriveBy,
    extendedUntil: null,
    status: "reserved",
    source: input.source ?? (staff ? "phone" : "online"),
    paid: false,
  }
  db.umbrellaReservations.push(r)
  return ok(r)
}

function findRes(db: Db, id: string): UmbrellaReservation | undefined {
  return db.umbrellaReservations.find((r) => r.id === id)
}

// The guest has arrived: the spot is occupied for the rest of the day.
export function markArrived(db: Db, actor: Actor, id: string): Result<UmbrellaReservation> {
  if (!isStaff(actor)) return fail("common.forbidden")
  const r = findRes(db, id)
  if (!r) return fail("umb.notFound")
  if (r.status !== "reserved") return fail("umb.notReserved")
  if (r.date !== today(db)) return fail("umb.notToday")
  r.status = "occupied"
  return ok(r)
}

// Reception keeps a late guest's spot longer ("HH:MM", later than the current hold).
export function extendHold(db: Db, actor: Actor, id: string, until: string): Result<UmbrellaReservation> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const r = findRes(db, id)
  if (!r) return fail("umb.notFound")
  if (r.status !== "reserved") return fail("umb.notReserved")
  if (!/^\d{2}:\d{2}$/.test(until)) return fail("umb.arriveInvalid")
  const close = baseOf(db, spotOf(db, r.spotId)!.baseId).close
  if (toMin(until) <= toMin(holdUntil(db, r))) return fail("umb.extendLater", { until: holdUntil(db, r) })
  if (toMin(until) > toMin(close)) return fail("umb.extendClose", { close })
  r.extendedUntil = until
  return ok(r)
}

export function cancelReservation(db: Db, actor: Actor, id: string): Result<UmbrellaReservation> {
  const r = findRes(db, id)
  if (!r) return fail("umb.notFound")
  if (actor.role === "instructor") return fail("common.forbidden")
  if (actor.role === "client" && (!r.clientId || (r.clientId !== actor.id && !isParentOf(db, actor.id, r.clientId)))) return fail("common.forbidden")
  if (!ACTIVE.includes(r.status)) return fail("umb.notActive")
  if (r.paid) return fail("umb.paidCannotCancel")
  r.status = "cancelled"
  return ok(r)
}

// Charges the spot's day price: onto the client's tab, or cash now (walk-ins without a profile).
// Charging means the guest is there, so the spot becomes occupied.
export function chargeUmbrella(db: Db, actor: Actor, id: string, pay: "cash" | "tab"): Result<UmbrellaReservation> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const r = findRes(db, id)
  if (!r) return fail("umb.notFound")
  if (!ACTIVE.includes(r.status)) return fail("umb.notActive")
  if (r.paid) return fail("umb.alreadyPaid")
  if (pay === "tab" && !r.clientId) return fail("umb.tabNeedsClient")
  const spot = spotOf(db, r.spotId)!
  const label = spot.kind === "set" ? "Чадър" : "Сянка"
  const entry = addTabEntry(db, {
    clientId: r.clientId,
    baseId: spot.baseId,
    source: "umbrella",
    description: `${label} №${spot.number} · ${r.date.slice(8, 10)}.${r.date.slice(5, 7)}`,
    amount: spot.price,
    refId: r.id,
  })
  if (pay === "cash") {
    recordPayment(db, { clientId: r.clientId, baseId: spot.baseId, amount: entry.amount, method: "cash", entryIds: [entry.id], by: actor.id })
  }
  r.paid = true
  r.status = "occupied"
  return ok(r)
}

// A guest who comes to the beach without a reservation: seat now and charge in one step.
export function seatWalkIn(
  db: Db,
  actor: Actor,
  input: { spotId: string; clientId: string | null; name: string; phone: string; pay: "cash" | "tab" },
): Result<UmbrellaReservation> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  if (input.pay === "tab" && !input.clientId) return fail("umb.tabNeedsClient")
  const now = nowHm(db)
  const res = reserveSpot(db, actor, { ...input, date: today(db), arriveBy: now, source: "reception" })
  if (!res.ok) return res
  const charged = chargeUmbrella(db, actor, res.value.id, input.pay)
  if (!charged.ok) {
    db.umbrellaReservations = db.umbrellaReservations.filter((r) => r.id !== res.value.id)
    return charged
  }
  return charged
}
