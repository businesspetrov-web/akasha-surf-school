// app/lib/domain/bookings.ts
// Booking lifecycle: book → pay → move → cancel → credit, plus rentals, no-shows, weather and
// instructor transfers. Every rule from the interview's acceptance criteria is enforced here, so the
// UI can never double-book an instructor or a board.
import type { BaseId, Booking, Db, Level, LessonType, Participant, Payment, Product, Result, Session, SportId } from "@/types/domain"
import { uid } from "@/lib/ids"
import { addDays, minutesUntil, toMin, fromMin } from "@/lib/time"
import { equipmentFor, equipmentFree, findSlots, instructorBusy, INDIVIDUAL_MAX, sessionSpan } from "./availability"
import { clientName, clientOf, fail, inSeason, isStaff, money, nextBookingCode, nowHm, ok, sportOf, stamp, tierFor, today, baseOf, type Actor } from "./core"
import { grantCredit, spendCredit } from "./credits"
import { notify } from "./notify"
import { lessonQuote, PRODUCT_DAYS, PRODUCT_HOURS, rentalPrice, type RentalMode } from "./pricing"
import { addTabEntry, isParentOf, recordPayment } from "./tab"
import { hasWaiver, missingWaivers } from "./clients"
import { instructorGate } from "./access"

export interface LessonInput {
  clientId: string
  baseId: BaseId
  sportId: SportId
  level: Level
  type: LessonType
  seats: number
  date: string
  start: string
  product: Product
  instructorId: string | null // an explicitly chosen instructor (paid extra); null = automatic
  participants?: Participant[]
  packageId?: string | null
  pay: "online" | "cash" | "unpaid"
  channel?: Payment["channel"]
  useCredit?: boolean
  source?: Booking["source"]
}

function ownsOrParent(db: Db, actor: Actor, clientId: string): boolean {
  return actor.id === clientId || isParentOf(db, actor.id, clientId)
}

// Online booking rules that only apply to the client himself.
function onlineGate(db: Db, date: string): Result<true> {
  if (!db.settings.onlineBookingOpen) return fail("book.onlineClosed")
  if (!inSeason(db, date)) return fail("book.outOfSeason")
  return ok(true)
}

export function packageUsable(db: Db, packageId: string, q: { sportId: SportId; level: Level; type: LessonType; date: string }): Result<true> {
  const p = db.packages.find((x) => x.id === packageId)
  if (!p) return fail("pkg.notFound")
  if (p.sportId !== q.sportId || p.type !== q.type) return fail("pkg.wrongSport")
  if (q.date > p.validUntil) return fail("pkg.expired")
  if (p.usedHours >= p.hours) return fail("pkg.usedUp")
  return ok(true)
}

export function createLessonBooking(db: Db, actor: Actor, input: LessonInput): Result<Booking> {
  const client = clientOf(db, input.clientId)
  if (!client) return fail("client.notFound")
  const sport = sportOf(db, input.sportId)
  if (!sport.lesson) return fail("book.notALesson")

  if (actor.role === "client") {
    if (!ownsOrParent(db, actor, input.clientId)) return fail("common.forbidden")
    const gate = onlineGate(db, input.date)
    if (!gate.ok) return gate
    if (input.pay !== "online") return fail("book.onlinePayRequired")
  } else if (actor.role === "instructor") {
    return fail("common.forbidden")
  }

  const participants = normaliseParticipants(db, input)
  const seats = participants.length
  if (seats < 1) return fail("book.seatsMin")
  if (sport.groupOnly && input.type !== "group") return fail("book.groupOnly")
  if (input.type === "individual" && seats > INDIVIDUAL_MAX) return fail("avail.individualMax")
  if (input.type === "group" && seats > sport.groupMax) return fail("book.groupMax", { max: sport.groupMax })

  // Waiver once per season, before the first lesson; children need the child waiver from a parent.
  const missing = missingWaivers(db, participants.map((p) => p.clientId).filter((x): x is string => !!x))
  if (actor.role === "client" && missing.length > 0) return fail("waiver.missing", { name: clientName(db, missing[0]) })

  let usingPackage = false
  if (input.packageId) {
    const pu = packageUsable(db, input.packageId, input)
    if (!pu.ok) return pu
    usingPackage = true
  }

  const [slot] = findSlots(db, {
    baseId: input.baseId,
    sportId: input.sportId,
    level: input.level,
    type: input.type,
    seats,
    date: input.date,
    start: input.start,
    instructorId: input.instructorId,
    staff: isStaff(actor),
  })
  if (!slot || !slot.available || !slot.instructorId) return fail(slot?.reason ?? "avail.unavailable")

  const equip = equipmentFor(db, input.baseId, input.sportId, input.level, seats)
  if (!equip.ok) return equip

  // Session: join the existing group session or open a new one.
  let session = slot.sessionId ? db.sessions.find((s) => s.id === slot.sessionId) : undefined
  if (!session) {
    session = {
      id: uid("ses"),
      baseId: input.baseId,
      sportId: input.sportId,
      level: input.level,
      type: input.type,
      date: input.date,
      start: input.start,
      durationMin: sport.durationMin,
      instructorId: slot.instructorId,
      status: "scheduled",
      note: "",
      rebookUnlocked: false,
    }
    db.sessions.push(session)
  }

  const chosen = input.instructorId !== null
  const booking: Booking = {
    id: uid("bk"),
    code: nextBookingCode(db),
    kind: "lesson",
    baseId: input.baseId,
    sportId: input.sportId,
    level: input.level,
    sessionId: session.id,
    clientId: input.clientId,
    participants,
    seats,
    date: input.date,
    start: input.start,
    durationMin: sport.durationMin,
    equipment: equip.value,
    price: 0,
    paidBy: "unpaid",
    packageId: input.packageId ?? null,
    instructorChosen: chosen,
    instructorConfirmed: !chosen || isStaff(actor),
    insurance: false,
    status: "booked",
    source: input.source ?? (actor.role === "client" ? "online" : "reception"),
    createdAt: stamp(db),
    createdBy: actor.id,
    cancelledAt: null,
    returnedAt: null,
  }

  const baseName = baseOf(db, input.baseId).name.bg
  if (usingPackage) {
    const pkg = db.packages.find((p) => p.id === input.packageId)!
    pkg.usedHours += 1
    booking.paidBy = "package"
    if (chosen) {
      // The package is prepaid; the instructor-choice extra goes onto the tab.
      addTabEntry(db, {
        clientId: input.clientId,
        baseId: input.baseId,
        source: "lesson",
        description: `Избран инструктор · ${booking.code}`,
        amount: db.settings.instructorChoiceFee,
        refId: booking.id,
      })
    }
  } else {
    const quote = lessonQuote(db, { ...input, seats, instructorChosen: chosen, client })
    booking.price = quote.total
    if (input.product !== "single") {
      const pkg = {
        id: uid("pkg"),
        clientId: input.clientId,
        sportId: input.sportId,
        level: input.level,
        type: input.type,
        hours: PRODUCT_HOURS[input.product],
        usedHours: 1,
        purchasedOn: today(db),
        validUntil: addDays(input.date, PRODUCT_DAYS[input.product] - 1),
        price: quote.total,
      }
      db.packages.push(pkg)
      booking.packageId = pkg.id
    }
    const label = input.product === "single" ? sport.name.bg : `${sport.name.bg} · пакет ${PRODUCT_HOURS[input.product]}ч`
    const entries = [
      addTabEntry(db, {
        clientId: input.clientId,
        baseId: input.baseId,
        source: "lesson",
        description: `${label} · ${booking.code}`,
        amount: quote.total,
        refId: booking.id,
      }),
    ]
    let net = quote.total
    if (input.useCredit) {
      const spent = spendCredit(db, input.clientId, net)
      if (spent > 0) {
        entries.push(addTabEntry(db, { clientId: input.clientId, baseId: input.baseId, source: "other", description: `Използван кредит · ${booking.code}`, amount: -spent, refId: booking.id }))
        net = money(net - spent)
      }
    }
    if (input.pay === "online") {
      recordPayment(db, { clientId: input.clientId, baseId: input.baseId, amount: net, method: net > 0 ? "online" : "credit", channel: input.channel ?? "card", entryIds: entries.map((e) => e.id), by: actor.id })
      booking.paidBy = net > 0 ? "online" : "credit"
    } else if (input.pay === "cash") {
      recordPayment(db, { clientId: input.clientId, baseId: input.baseId, amount: net, method: "cash", entryIds: entries.map((e) => e.id), by: actor.id })
      booking.paidBy = "cash"
    }
  }

  db.bookings.push(booking)

  for (const p of participants) {
    if (p.invited && p.email) {
      notify(db, { channel: "email", audience: "client", to: p.email, subject: "email.groupInvite", body: `${sport.name.bg} · ${input.date} ${input.start} · ${clientName(db, input.clientId)}`, refId: booking.id })
    }
  }
  notify(db, { channel: "email", audience: "client", to: input.clientId, subject: "email.bookingConfirmed", body: `${booking.code} · ${sport.name.bg} · ${input.date} ${input.start} · ${baseName}`, refId: booking.id })
  if (!booking.instructorConfirmed) {
    notify(db, { channel: "app", audience: "reception", to: input.baseId, subject: "notif.confirmInstructor", body: `${booking.code} · ${clientName(db, input.clientId)}`, refId: booking.id })
  }
  return ok(booking)
}

function normaliseParticipants(db: Db, input: LessonInput): Participant[] {
  if (input.participants && input.participants.length > 0) {
    return input.participants.map((p) => ({
      ...p,
      name: p.name.trim(),
      email: p.email.trim(),
      invited: !p.clientId && !!p.email.trim(),
      registered: !!p.clientId,
    }))
  }
  const c = clientOf(db, input.clientId)!
  const list: Participant[] = [{ clientId: c.id, name: `${c.firstName} ${c.lastName}`, email: c.email, invited: false, registered: true }]
  for (let i = 1; i < input.seats; i++) list.push({ clientId: null, name: `Гост ${i}`, email: "", invited: false, registered: false })
  return list
}

// What the client actually paid for this booking (the refundable amount).
// Rental insurance is non-refundable, so it never turns into credit.
export function paidFor(db: Db, bookingId: string): number {
  return money(db.tab.filter((e) => e.refId === bookingId && e.paymentId && e.source !== "insurance").reduce((s, e) => s + e.amount, 0))
}

function releaseSession(db: Db, sessionId: string | null, excludeBookingId: string): void {
  if (!sessionId) return
  const still = db.bookings.some((b) => b.sessionId === sessionId && b.id !== excludeBookingId && b.status === "booked")
  if (!still) {
    const s = db.sessions.find((x) => x.id === sessionId)
    if (s && s.status === "scheduled") s.status = "cancelled"
  }
}

function sessionOf(db: Db, b: Booking): Session | undefined {
  return b.sessionId ? db.sessions.find((s) => s.id === b.sessionId) : undefined
}

// Client: free cancellation up to 24h before → credit. Later only via the manager, at his discretion.
export function cancelBooking(db: Db, actor: Actor, bookingId: string, opts: { credit?: number } = {}): Result<Booking> {
  const b = db.bookings.find((x) => x.id === bookingId)
  if (!b) return fail("book.notFound")
  if (b.status !== "booked") return fail("book.notActive")
  const mins = minutesUntil(db.settings.demoNow, b.date, b.start)
  const late = mins < db.settings.cancelHours * 60
  const unlocked = sessionOf(db, b)?.rebookUnlocked ?? false

  if (actor.role === "client") {
    if (!ownsOrParent(db, actor, b.clientId)) return fail("common.forbidden")
    if (late && !unlocked) return fail("cancel.tooLateClient", { hours: db.settings.cancelHours })
  } else if (actor.role === "reception") {
    if (late && !unlocked) return fail("cancel.managerOnly")
  } else if (actor.role !== "manager") {
    return fail("common.forbidden")
  }

  let credit = 0
  if (b.packageId && b.paidBy === "package") {
    const pkg = db.packages.find((p) => p.id === b.packageId)
    if (pkg && pkg.usedHours > 0) pkg.usedHours -= 1 // the hour goes back into the package
  } else if (b.packageId) {
    // The booking that bought the package: the package stays, its first hour is returned.
    const pkg = db.packages.find((p) => p.id === b.packageId)
    if (pkg && pkg.usedHours > 0) pkg.usedHours -= 1
  } else if (!late || unlocked) {
    credit = paidFor(db, b.id)
  } else {
    credit = Math.max(0, Math.min(opts.credit ?? 0, paidFor(db, b.id)))
  }
  // Unpaid lines of a cancelled booking are removed from the tab.
  db.tab = db.tab.filter((e) => !(e.refId === b.id && !e.paymentId))

  b.status = "cancelled"
  b.cancelledAt = stamp(db)
  releaseSession(db, b.sessionId, b.id)
  const c = credit > 0 ? grantCredit(db, b.clientId, credit, `Отмяна ${b.code}`) : null
  notify(db, {
    channel: "email",
    audience: "client",
    to: b.clientId,
    subject: c ? "email.cancelledWithCredit" : "email.cancelled",
    body: c ? `${b.code} · €${c.amount.toFixed(2)} → ${db.settings.seasonEnd}` : b.code,
    refId: b.id,
  })
  return ok(b)
}

export function moveBooking(db: Db, actor: Actor, bookingId: string, to: { date: string; start: string; instructorId?: string | null }): Result<Booking> {
  const b = db.bookings.find((x) => x.id === bookingId)
  if (!b || b.kind !== "lesson") return fail("book.notFound")
  if (b.status !== "booked") return fail("book.notActive")
  const old = sessionOf(db, b)
  const unlocked = old?.rebookUnlocked ?? false

  if (actor.role === "client") {
    if (!ownsOrParent(db, actor, b.clientId)) return fail("common.forbidden")
    if (minutesUntil(db.settings.demoNow, b.date, b.start) < db.settings.cancelHours * 60 && !unlocked) {
      return fail("move.tooLateClient", { hours: db.settings.cancelHours })
    }
    const gate = onlineGate(db, to.date)
    if (!gate.ok) return gate
  } else if (actor.role === "instructor") {
    // actor.id is the staff user id; the session holds the instructor record id.
    const me = db.staff.find((u) => u.id === actor.id)?.instructorId ?? null
    if (!old || !me || me !== old.instructorId) return fail("common.forbidden")
    const access = instructorGate(db, actor, "canMoveLessons")
    if (!access.ok) return access
  }

  const keepInstructor = to.instructorId !== undefined ? to.instructorId : b.instructorChosen ? (old?.instructorId ?? null) : null
  const [slot] = findSlots(db, {
    baseId: b.baseId,
    sportId: b.sportId,
    level: b.level,
    type: old?.type ?? "individual",
    seats: b.seats,
    date: to.date,
    start: to.start,
    instructorId: keepInstructor,
    excludeBookingId: b.id,
    staff: isStaff(actor),
  })
  if (!slot || !slot.available || !slot.instructorId) return fail(slot?.reason ?? "avail.unavailable")

  releaseSession(db, b.sessionId, b.id)
  let session = slot.sessionId ? db.sessions.find((s) => s.id === slot.sessionId) : undefined
  if (!session) {
    session = {
      id: uid("ses"),
      baseId: b.baseId,
      sportId: b.sportId,
      level: b.level,
      type: old?.type ?? "individual",
      date: to.date,
      start: to.start,
      durationMin: sportOf(db, b.sportId).durationMin,
      instructorId: slot.instructorId,
      status: "scheduled",
      note: "",
      rebookUnlocked: false,
    }
    db.sessions.push(session)
  }
  b.sessionId = session.id
  b.date = to.date
  b.start = to.start
  notify(db, { channel: "email", audience: "client", to: b.clientId, subject: "email.moved", body: `${b.code} · ${to.date} ${to.start}`, refId: b.id })
  return ok(b)
}

// Hand a whole session to a colleague at once; the colleague is notified, the client too unless
// the manager switched that off.
export function transferSession(db: Db, actor: Actor, sessionId: string, toInstructorId: string): Result<Session> {
  const s = db.sessions.find((x) => x.id === sessionId)
  if (!s || s.status !== "scheduled") return fail("session.notFound")
  if (actor.role === "client") return fail("common.forbidden")
  const staffUser = db.staff.find((u) => u.id === actor.id)
  if (actor.role === "instructor" && staffUser?.instructorId !== s.instructorId) return fail("common.forbidden")
  const access = instructorGate(db, actor, "canTransfer")
  if (!access.ok) return access
  const target = db.instructors.find((i) => i.id === toInstructorId && i.active)
  if (!target) return fail("session.noSuchInstructor")
  if (!target.sports.includes(s.sportId) || !target.baseIds.includes(s.baseId)) return fail("session.instructorCannotTeach")
  if (instructorBusy(db, target.id, s.date, ...sessionSpan(s), s.id)) return fail("avail.instructorBusy")
  const from = db.instructors.find((i) => i.id === s.instructorId)?.name ?? ""
  s.instructorId = target.id
  notify(db, { channel: "app", audience: "instructor", to: target.id, subject: "notif.transferred", body: `${s.date} ${s.start} · ${sportOf(db, s.sportId).name.bg} · ${from}`, refId: s.id })
  if (db.settings.showTransferToClient) {
    for (const b of db.bookings.filter((x) => x.sessionId === s.id && x.status === "booked")) {
      notify(db, { channel: "email", audience: "client", to: b.clientId, subject: "email.instructorChanged", body: `${b.code} · ${target.name}`, refId: b.id })
    }
  }
  return ok(s)
}

export function confirmInstructor(db: Db, actor: Actor, bookingId: string): Result<Booking> {
  if (actor.role !== "reception" && actor.role !== "manager") return fail("common.forbidden")
  const b = db.bookings.find((x) => x.id === bookingId)
  if (!b) return fail("book.notFound")
  b.instructorConfirmed = true
  notify(db, { channel: "email", audience: "client", to: b.clientId, subject: "email.instructorConfirmed", body: b.code, refId: b.id })
  return ok(b)
}

// No-show: the hour is lost (no refund, no credit) and counted on the profile.
export function markNoShow(db: Db, actor: Actor, bookingId: string): Result<Booking> {
  if (actor.role === "client") return fail("common.forbidden")
  const b = db.bookings.find((x) => x.id === bookingId)
  if (!b || b.status !== "booked") return fail("book.notActive")
  b.status = "no_show"
  const c = clientOf(db, b.clientId)
  if (c) c.noShows += 1
  return ok(b)
}

export function completeSession(db: Db, actor: Actor, sessionId: string): Result<Session> {
  if (actor.role === "client") return fail("common.forbidden")
  const s = db.sessions.find((x) => x.id === sessionId)
  if (!s || s.status !== "scheduled") return fail("session.notFound")
  s.status = "done"
  for (const b of db.bookings.filter((x) => x.sessionId === s.id && x.status === "booked")) b.status = "completed"
  return ok(s)
}

// Bad weather: reception cancels (full credit), switches the sport, or unlocks self-rebooking.
export function weatherAction(
  db: Db,
  actor: Actor,
  sessionId: string,
  action: "cancel_credit" | "change_sport" | "unlock_rebook",
  newSportId?: SportId,
): Result<Session> {
  if (actor.role !== "reception" && actor.role !== "manager") return fail("common.forbidden")
  const s = db.sessions.find((x) => x.id === sessionId)
  if (!s || s.status !== "scheduled") return fail("session.notFound")
  const bookings = db.bookings.filter((b) => b.sessionId === s.id && b.status === "booked")
  if (action === "cancel_credit") {
    for (const b of bookings) {
      const credit = b.paidBy === "package" ? 0 : paidFor(db, b.id)
      if (b.paidBy === "package" || b.packageId) {
        const pkg = db.packages.find((p) => p.id === b.packageId)
        if (pkg && pkg.usedHours > 0) pkg.usedHours -= 1
      }
      db.tab = db.tab.filter((e) => !(e.refId === b.id && !e.paymentId))
      b.status = "cancelled"
      b.cancelledAt = stamp(db)
      const c = credit > 0 ? grantCredit(db, b.clientId, credit, `Лошо време ${b.code}`) : null
      notify(db, { channel: "email", audience: "client", to: b.clientId, subject: "email.weatherCancelled", body: c ? `${b.code} · €${c.amount.toFixed(2)}` : b.code, refId: b.id })
    }
    s.status = "cancelled"
    s.note = "Лошо време"
  } else if (action === "change_sport") {
    if (!newSportId) return fail("weather.pickSport")
    const sport = sportOf(db, newSportId)
    const inst = db.instructors.find((i) => i.id === s.instructorId)
    if (!sport.lesson || !sport.bases.includes(s.baseId)) return fail("avail.notAtBase")
    if (!inst?.sports.includes(newSportId)) return fail("session.instructorCannotTeach")
    const seats = bookings.reduce((n, b) => n + b.seats, 0)
    const eq = equipmentFor(db, s.baseId, newSportId, s.level, seats)
    if (!eq.ok) return eq
    const [from, to] = [toMin(s.start), toMin(s.start) + sport.durationMin]
    const free = equipmentFree(db, eq.value, s.date, from, to)
    if (!free.ok) return free
    s.sportId = newSportId
    s.durationMin = sport.durationMin
    s.note = "Сменен спорт (време)"
    for (const b of bookings) {
      b.sportId = newSportId
      b.durationMin = sport.durationMin
      const eqB = equipmentFor(db, s.baseId, newSportId, s.level, b.seats)
      b.equipment = eqB.ok ? eqB.value : []
      notify(db, { channel: "email", audience: "client", to: b.clientId, subject: "email.sportChanged", body: `${b.code} · ${sport.name.bg}`, refId: b.id })
    }
  } else {
    s.rebookUnlocked = true
    s.note = "Презаписване отключено"
    for (const b of bookings) {
      notify(db, { channel: "email", audience: "client", to: b.clientId, subject: "email.rebookUnlocked", body: b.code, refId: b.id })
    }
  }
  return ok(s)
}

export interface RentalInput {
  clientId: string
  baseId: BaseId
  sportId: SportId
  level: Level
  qty: number
  date: string
  start: string
  mode: RentalMode
  hours: number
  insurance: boolean
  pay: "online" | "cash" | "unpaid"
  channel?: Payment["channel"]
}

export function createRental(db: Db, actor: Actor, r: RentalInput): Result<Booking> {
  const client = clientOf(db, r.clientId)
  if (!client) return fail("client.notFound")
  const sport = sportOf(db, r.sportId)
  if (!sport.rental) return fail("rent.notRentable")
  if (!sport.bases.includes(r.baseId)) return fail("avail.notAtBase")
  if (!(r.qty >= 1)) return fail("rent.qtyMin")
  if (actor.role === "client") {
    if (!ownsOrParent(db, actor, r.clientId)) return fail("common.forbidden")
    if (r.mode === "open") return fail("rent.openOnSiteOnly")
    const gate = onlineGate(db, r.date)
    if (!gate.ok) return gate
    if (r.pay !== "online") return fail("book.onlinePayRequired")
    if (minutesUntil(db.settings.demoNow, r.date, r.start) <= 0) return fail("avail.past")
  } else if (actor.role === "instructor") {
    return fail("common.forbidden")
  }
  if (actor.role === "client" && !hasWaiver(db, r.clientId)) return fail("waiver.missing", { name: clientName(db, r.clientId) })

  const base = baseOf(db, r.baseId)
  const startMin = toMin(r.start)
  if (startMin < toMin(base.open) || startMin >= toMin(base.close)) return fail("rent.outsideHours")
  const durationMin = r.mode === "hours" ? Math.round(r.hours * 60) : r.mode === "day" ? toMin(base.close) - startMin : null
  if (r.mode === "hours" && !(r.hours >= 1)) return fail("rent.hoursMin")
  const end = durationMin === null ? toMin(base.close) : startMin + durationMin
  if (end > toMin(base.close)) return fail("rent.pastClosing", { close: base.close })
  const equip = equipmentFor(db, r.baseId, r.sportId, r.level, r.qty)
  if (!equip.ok) return equip
  const free = equipmentFree(db, equip.value, r.date, startMin, end)
  if (!free.ok) return free

  const kinds = sport.equipment.map((kind) => ({ kind, tier: tierFor(kind, r.level, sport) }))
  const price = r.mode === "open" ? 0 : rentalPrice(db, kinds, r.qty, r.mode, r.hours)
  const booking: Booking = {
    id: uid("bk"),
    code: nextBookingCode(db),
    kind: "rental",
    baseId: r.baseId,
    sportId: r.sportId,
    level: r.level,
    sessionId: null,
    clientId: r.clientId,
    participants: [{ clientId: r.clientId, name: clientName(db, r.clientId), email: client.email, invited: false, registered: true }],
    seats: r.qty,
    date: r.date,
    start: r.start,
    durationMin,
    equipment: equip.value,
    price,
    paidBy: "unpaid",
    packageId: null,
    instructorChosen: false,
    instructorConfirmed: true,
    insurance: r.insurance,
    status: "booked",
    source: actor.role === "client" ? "online" : "reception",
    createdAt: stamp(db),
    createdBy: actor.id,
    cancelledAt: null,
    returnedAt: null,
  }
  db.bookings.push(booking)
  const entries = []
  if (price > 0) {
    const label = r.mode === "day" ? "цял ден" : `${r.hours}ч`
    entries.push(addTabEntry(db, { clientId: r.clientId, baseId: r.baseId, source: "rental", description: `Наем ${sport.name.bg} × ${r.qty} · ${label} · ${booking.code}`, amount: price, refId: booking.id }))
  }
  if (r.insurance) {
    entries.push(addTabEntry(db, { clientId: r.clientId, baseId: r.baseId, source: "insurance", description: `Застраховка · ${booking.code}`, amount: db.settings.rentalInsuranceFee * r.qty, refId: booking.id }))
  }
  if (entries.length > 0 && r.pay !== "unpaid") {
    const amount = entries.reduce((s, e) => s + e.amount, 0)
    recordPayment(db, { clientId: r.clientId, baseId: r.baseId, amount, method: r.pay, channel: r.pay === "online" ? (r.channel ?? "card") : null, entryIds: entries.map((e) => e.id), by: actor.id })
    booking.paidBy = r.pay
  }
  if (actor.role === "client") {
    notify(db, { channel: "email", audience: "client", to: r.clientId, subject: "email.rentalConfirmed", body: `${booking.code} · ${sport.name.bg} × ${r.qty} · ${r.date} ${r.start}`, refId: booking.id })
  }
  return ok(booking)
}

// Return of rented equipment. An open rental is charged now, per started hour.
export function returnRental(db: Db, actor: Actor, bookingId: string): Result<Booking> {
  if (actor.role !== "reception" && actor.role !== "manager") return fail("common.forbidden")
  const b = db.bookings.find((x) => x.id === bookingId)
  if (!b || b.kind !== "rental" || b.status !== "booked") return fail("book.notActive")
  const now = nowHm(db)
  b.returnedAt = `${today(db)}T${now}:00`
  b.status = "completed"
  if (b.durationMin === null) {
    const mins = Math.max(1, toMin(now) - toMin(b.start))
    const hours = Math.ceil(mins / 60)
    const sport = sportOf(db, b.sportId)
    const kinds = sport.equipment.map((kind) => ({ kind, tier: tierFor(kind, b.level, sport) }))
    const price = rentalPrice(db, kinds, b.seats, "hours", hours)
    b.price = price
    b.durationMin = mins
    addTabEntry(db, { clientId: b.clientId, baseId: b.baseId, source: "rental", description: `Отворен наем ${sport.name.bg} × ${b.seats} · ${hours}ч · ${b.code}`, amount: price, refId: b.id })
  }
  return ok(b)
}

// Minutes left of a fixed rental (negative = overdue). Null for open rentals.
export function rentalMinutesLeft(db: Db, b: Booking): number | null {
  if (b.kind !== "rental" || b.durationMin === null || b.status !== "booked") return null
  return minutesUntil(db.settings.demoNow, b.date, fromMin(toMin(b.start) + b.durationMin))
}
