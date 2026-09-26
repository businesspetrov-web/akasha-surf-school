// app/lib/domain/events.ts
// Camps and online events. Camps are organised offline: reception blocks the slot and holds the
// equipment (usually the first/last 2 hours of the day), bookings already in that window are listed
// so reception handles them by hand. Online events (Paddle Out type) are created by the team and
// clients sign up online until the day before — renting a board or bringing their own.
import type { BaseId, Booking, Db, EquipUse, EventSignup, Payment, Result, SlotBlock, SportId, SurfEvent, L10n } from "@/types/domain"
import { uid } from "@/lib/ids"
import { overlaps, toMin } from "@/lib/time"
import { baseOf, canHandleMoney, clientOf, fail, money, ok, stamp, today, type Actor } from "./core"
import { bookingSpan } from "./availability"
import { notify } from "./notify"
import { addTabEntry, isParentOf, recordPayment } from "./tab"

const HM = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE = /^\d{4}-\d{2}-\d{2}$/

// ---- Camps & slot blocks -------------------------------------------------------------------------

export interface BlockInput {
  baseId: BaseId
  date: string
  start: string
  end: string
  kind?: SlotBlock["kind"] // default "camp"
  sports?: SportId[] // empty = all sports
  equipment: EquipUse[]
  reason: string
}

// Active bookings that overlap the block: same base and date, and either a blocked sport or one of
// the held equipment pools. Reception calls these clients by hand.
export function affectedBookings(db: Db, bl: Pick<SlotBlock, "baseId" | "date" | "start" | "end" | "sports" | "equipment">): Booking[] {
  const from = toMin(bl.start)
  const to = toMin(bl.end)
  const pools = new Set(bl.equipment.map((u) => u.poolId))
  return db.bookings.filter((b) => {
    if (b.baseId !== bl.baseId || b.date !== bl.date || b.status !== "booked") return false
    const [a, e] = bookingSpan(db, b)
    if (!overlaps(from, to, a, e)) return false
    const sportHit = bl.sports.length === 0 || bl.sports.includes(b.sportId)
    const equipHit = b.equipment.some((u) => pools.has(u.poolId))
    return sportHit || equipHit
  })
}

export function validateBlock(db: Db, input: BlockInput): Result<true> {
  if (!DATE.test(input.date)) return fail("events.dateInvalid")
  if (!HM.test(input.start) || !HM.test(input.end)) return fail("events.timeInvalid")
  if (toMin(input.end) <= toMin(input.start)) return fail("events.endBeforeStart")
  const base = baseOf(db, input.baseId)
  if (toMin(input.start) < toMin(base.open) || toMin(input.end) > toMin(base.close)) {
    return fail("events.outsideHours", { open: base.open, close: base.close })
  }
  if (!input.reason.trim()) return fail("events.reasonRequired")
  const seen = new Set<string>()
  for (const u of input.equipment) {
    const pool = db.pools.find((p) => p.id === u.poolId)
    if (!pool || pool.baseId !== input.baseId) return fail("avail.noEquipmentAtBase")
    if (seen.has(u.poolId)) return fail("events.equipDuplicate")
    seen.add(u.poolId)
    if (!Number.isInteger(u.qty) || u.qty < 1) return fail("events.equipQtyMin")
    if (u.qty > pool.qty) return fail("events.equipOverPool", { max: pool.qty })
  }
  return ok(true)
}

// A camp (or a plain block) — reception/manager only. Returns the block and the bookings to handle.
export function createCampBlock(db: Db, actor: Actor, input: BlockInput): Result<{ block: SlotBlock; affected: Booking[] }> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const v = validateBlock(db, input)
  if (!v.ok) return v
  const block: SlotBlock = {
    id: uid("blk"),
    baseId: input.baseId,
    date: input.date,
    start: input.start,
    end: input.end,
    kind: input.kind ?? "camp",
    sports: [...(input.sports ?? [])],
    equipment: input.equipment.filter((u) => u.qty > 0).map((u) => ({ poolId: u.poolId, qty: u.qty })),
    reason: input.reason.trim(),
    createdBy: actor.id,
  }
  db.blocks.push(block)
  const affected = affectedBookings(db, block)
  if (affected.length > 0) {
    notify(db, { channel: "app", audience: "reception", to: block.baseId, subject: "notif.blockAffects", body: `${block.date} ${block.start}–${block.end} · ${affected.map((b) => b.code).join(", ")}`, refId: block.id })
  }
  return ok({ block, affected })
}

export function removeBlock(db: Db, actor: Actor, blockId: string): Result<SlotBlock> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const i = db.blocks.findIndex((b) => b.id === blockId)
  if (i < 0) return fail("events.blockNotFound")
  const [removed] = db.blocks.splice(i, 1)
  return ok(removed!)
}

// ---- Online events -----------------------------------------------------------------------------

export interface EventInput {
  title: L10n
  description: L10n
  baseId: BaseId
  date: string
  start: string
  durationMin: number
  capacity: number
  price: number
  boardRentalPrice: number
}

export function validateEvent(db: Db, e: EventInput): Result<true> {
  if (!e.title.bg.trim()) return fail("events.titleRequired")
  if (!db.bases.some((b) => b.id === e.baseId)) return fail("events.baseInvalid")
  if (!DATE.test(e.date)) return fail("events.dateInvalid")
  if (!HM.test(e.start)) return fail("events.timeInvalid")
  if (!Number.isInteger(e.durationMin) || e.durationMin < 15 || e.durationMin > 720) return fail("events.durationInvalid")
  if (!Number.isInteger(e.capacity) || e.capacity < 1) return fail("events.capacityMin")
  if (!Number.isFinite(e.price) || e.price < 0) return fail("events.priceInvalid")
  if (!Number.isFinite(e.boardRentalPrice) || e.boardRentalPrice < 0) return fail("events.priceInvalid")
  return ok(true)
}

function clean(e: EventInput): EventInput {
  const tb = e.title.bg.trim()
  const desc = e.description.bg.trim()
  return {
    ...e,
    title: { bg: tb, en: e.title.en.trim() || tb },
    description: { bg: desc, en: e.description.en.trim() || desc },
    price: money(e.price),
    boardRentalPrice: money(e.boardRentalPrice),
  }
}

export function createEvent(db: Db, actor: Actor, input: EventInput): Result<SurfEvent> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const v = validateEvent(db, input)
  if (!v.ok) return v
  if (input.date < today(db)) return fail("events.dateInPast")
  const ev: SurfEvent = { id: uid("ev"), ...clean(input), status: "open" }
  db.events.push(ev)
  return ok(ev)
}

export function updateEvent(db: Db, actor: Actor, eventId: string, patch: Partial<EventInput> & { status?: "open" | "closed" }): Result<SurfEvent> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const ev = db.events.find((e) => e.id === eventId)
  if (!ev) return fail("events.notFound")
  if (ev.status === "cancelled") return fail("events.cancelled")
  const next: EventInput = {
    title: patch.title ?? ev.title,
    description: patch.description ?? ev.description,
    baseId: patch.baseId ?? ev.baseId,
    date: patch.date ?? ev.date,
    start: patch.start ?? ev.start,
    durationMin: patch.durationMin ?? ev.durationMin,
    capacity: patch.capacity ?? ev.capacity,
    price: patch.price ?? ev.price,
    boardRentalPrice: patch.boardRentalPrice ?? ev.boardRentalPrice,
  }
  const v = validateEvent(db, next)
  if (!v.ok) return v
  const taken = signupsOf(db, ev.id).length
  if (next.capacity < taken) return fail("events.capacityBelowSignups", { n: taken })
  Object.assign(ev, clean(next))
  if (patch.status) ev.status = patch.status
  return ok(ev)
}

// Cancels the event and tells everybody who signed up. Unpaid on-site lines leave the tab; money
// paid online is refunded manually by the manager (the system only marks it — see cash.markRefund).
export function cancelEvent(db: Db, actor: Actor, eventId: string): Result<SurfEvent> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const ev = db.events.find((e) => e.id === eventId)
  if (!ev) return fail("events.notFound")
  if (ev.status === "cancelled") return fail("events.cancelled")
  ev.status = "cancelled"
  for (const s of signupsOf(db, ev.id)) {
    db.tab = db.tab.filter((e) => !(e.refId === s.id && !e.paymentId))
    notify(db, { channel: "email", audience: "client", to: s.clientId, subject: "email.eventCancelled", body: `${ev.title.bg} · ${ev.date} ${ev.start}`, refId: ev.id })
  }
  return ok(ev)
}

// ---- Sign-ups ----------------------------------------------------------------------------------

export function signupsOf(db: Db, eventId: string): EventSignup[] {
  return db.eventSignups.filter((s) => s.eventId === eventId)
}

export function spotsLeft(db: Db, ev: SurfEvent): number {
  return Math.max(0, ev.capacity - signupsOf(db, ev.id).length)
}

export function boardsNeeded(db: Db, eventId: string): number {
  return signupsOf(db, eventId).filter((s) => !s.bringOwnBoard).length
}

export function signupAmount(ev: Pick<SurfEvent, "price" | "boardRentalPrice">, bringOwnBoard: boolean): number {
  return money(ev.price + (bringOwnBoard ? 0 : ev.boardRentalPrice))
}

// Paid = its tab line has a payment (or, for sign-ups without a tab line, it was paid online).
export function signupPaid(db: Db, s: EventSignup): boolean {
  const lines = db.tab.filter((e) => e.refId === s.id)
  if (lines.length === 0) return s.paid === "online"
  return lines.every((e) => !!e.paymentId)
}

// Sign-ups are open until the day before the event (clients). Staff can still add people on the day.
export function signupOpen(db: Db, ev: SurfEvent, staff = false): boolean {
  if (ev.status !== "open") return false
  return staff ? ev.date >= today(db) : today(db) < ev.date
}

export function upcomingEvents(db: Db): SurfEvent[] {
  return db.events.filter((e) => e.status !== "cancelled" && e.date >= today(db)).sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start))
}

export interface SignupInput {
  eventId: string
  clientId: string
  bringOwnBoard: boolean
  pay: "online" | "onsite"
  channel?: Payment["channel"]
}

export function signUp(db: Db, actor: Actor, input: SignupInput): Result<EventSignup> {
  const staff = canHandleMoney(actor)
  if (!staff && actor.role !== "client") return fail("common.forbidden")
  if (actor.role === "client" && actor.id !== input.clientId && !isParentOf(db, actor.id, input.clientId)) return fail("common.forbidden")
  const ev = db.events.find((e) => e.id === input.eventId)
  if (!ev) return fail("events.notFound")
  if (ev.status !== "open") return fail("events.notOpen")
  if (!signupOpen(db, ev, staff)) return fail("events.deadlinePassed")
  const client = clientOf(db, input.clientId)
  if (!client) return fail("client.notFound")
  if (db.eventSignups.some((s) => s.eventId === ev.id && s.clientId === input.clientId)) return fail("events.alreadySignedUp")
  if (spotsLeft(db, ev) <= 0) return fail("events.full")

  const signup: EventSignup = {
    id: uid("evs"),
    eventId: ev.id,
    clientId: input.clientId,
    bringOwnBoard: input.bringOwnBoard,
    paid: input.pay,
    createdAt: stamp(db),
  }
  db.eventSignups.push(signup)

  const amount = signupAmount(ev, input.bringOwnBoard)
  if (amount > 0) {
    const entry = addTabEntry(db, {
      clientId: input.clientId,
      baseId: ev.baseId,
      source: "event",
      description: `${ev.title.bg}${input.bringOwnBoard ? "" : " + дъска"}`,
      amount,
      refId: signup.id,
      date: today(db),
    })
    if (input.pay === "online") {
      recordPayment(db, { clientId: input.clientId, baseId: ev.baseId, amount, method: "online", channel: input.channel ?? "card", entryIds: [entry.id], by: actor.id })
    }
  }
  notify(db, {
    channel: "email",
    audience: "client",
    to: input.clientId,
    subject: "email.eventSignup",
    body: `${ev.title.bg} · ${ev.date} ${ev.start} · €${amount.toFixed(2)}${input.pay === "online" ? "" : " (на място)"}`,
    refId: signup.id,
  })
  return ok(signup)
}

// The client may cancel an unpaid sign-up until the day before; a paid spot is held until the event
// and only the team can release it (any refund is then marked by the manager).
export function cancelSignup(db: Db, actor: Actor, signupId: string): Result<EventSignup> {
  const s = db.eventSignups.find((x) => x.id === signupId)
  if (!s) return fail("events.signupNotFound")
  const ev = db.events.find((e) => e.id === s.eventId)
  if (actor.role === "client") {
    if (actor.id !== s.clientId && !isParentOf(db, actor.id, s.clientId)) return fail("common.forbidden")
    if (ev && today(db) >= ev.date) return fail("events.cancelTooLate")
    if (db.tab.some((e) => e.refId === s.id && e.paymentId)) return fail("events.paidHeld")
  } else if (!canHandleMoney(actor)) {
    return fail("common.forbidden")
  }
  db.tab = db.tab.filter((e) => !(e.refId === s.id && !e.paymentId))
  db.eventSignups = db.eventSignups.filter((x) => x.id !== s.id)
  return ok(s)
}
