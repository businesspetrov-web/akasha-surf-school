// app/lib/domain/lessonreports.ts
// Lesson outcome reports (SchedulAI-inspired, adapted to Akasha). The instructor reports what really
// happened (actual minutes, what was taught, topics, level suggestions); reception / the manager
// confirms the final amount per booking. A shorter lesson is prorated (90 min €60 → 60 min €40,
// rounded to €0.50): unpaid lesson lines are reduced with a negative tab line, prepaid lessons get
// the difference back as credit (Akasha takes payment upfront), packages never change money.
import type { Booking, Db, Level, LessonReport, Result, Session } from "@/types/domain"
import { uid } from "@/lib/ids"
import { addDays, fromMin, minutesUntil, toMin } from "@/lib/time"
import { instructorCan, instructorGate } from "./access"
import { canHandleMoney, clientOf, fail, money, ok, stamp, today, type Actor } from "./core"
import { completeSession } from "./bookings"
import { setLevel } from "./clients"
import { grantCredit } from "./credits"
import { notify } from "./notify"
import { addTabEntry } from "./tab"

// Topic chips the instructor ticks. Stored as keys; the UI translates `lr.topic.<key>`.
export const LESSON_TOPICS = ["stance", "paddling", "catching", "popup", "balance", "turns", "safety", "etiquette", "theory"] as const

export interface ReportInput {
  actualMin: number
  taught: string
  topics: string[]
  levelSuggestions: { clientId: string; level: Level }[]
}

export type AdjustMode = "unpaid" | "paid" | "mixed" | "package" | "free"

export interface ProposedFinal {
  booking: Booking
  original: number
  proposed: number
  mode: AdjustMode
}

// ---- reads ------------------------------------------------------------------------------------

export function reportOf(db: Db, sessionId: string): LessonReport | undefined {
  return db.lessonReports.find((r) => r.sessionId === sessionId)
}

// Bookings whose charge a report can change: active lesson bookings of the session (no-shows lose
// the hour, cancelled ones are already settled).
export function reportBookings(db: Db, sessionId: string): Booking[] {
  return db.bookings.filter((b) => b.sessionId === sessionId && b.kind === "lesson" && (b.status === "booked" || b.status === "completed"))
}

// Prorated by actual / booked minutes, rounded to €0.50. Never more than the original.
export function proposedFinal(original: number, actualMin: number, durationMin: number): number {
  if (!(durationMin > 0) || actualMin >= durationMin) return money(original)
  const raw = (original * Math.max(0, actualMin)) / durationMin
  return Math.min(money(original), Math.round(raw * 2) / 2)
}

function lessonLines(db: Db, bookingId: string) {
  return db.tab.filter((e) => e.refId === bookingId && e.source === "lesson")
}

function adjustMode(db: Db, b: Booking): AdjustMode {
  if (b.packageId || b.paidBy === "package" || b.paidBy === "multisport") return "package"
  const lines = lessonLines(db, b.id)
  if (lines.length === 0 || b.price <= 0) return "free"
  const unpaid = lines.some((e) => !e.paymentId)
  const paid = lines.some((e) => !!e.paymentId)
  return unpaid && paid ? "mixed" : unpaid ? "unpaid" : "paid"
}

// What the admin sees before confirming: the original amount and the prorated proposal.
export function proposeFinals(db: Db, reportId: string): ProposedFinal[] {
  const r = db.lessonReports.find((x) => x.id === reportId)
  const s = r ? db.sessions.find((x) => x.id === r.sessionId) : undefined
  if (!r || !s) return []
  return reportBookings(db, s.id).map((b) => {
    const mode = adjustMode(db, b)
    const original = money(b.price)
    const proposed = mode === "package" || mode === "free" ? original : proposedFinal(original, r.actualMin, s.durationMin)
    return { booking: b, original, proposed, mode }
  })
}

// Participants (registered clients) of a session — whose level the instructor may suggest.
export function sessionParticipants(db: Db, sessionId: string): string[] {
  const ids = new Set<string>()
  for (const b of reportBookings(db, sessionId)) for (const p of b.participants) if (p.clientId) ids.add(p.clientId)
  return [...ids]
}

// Instructor's own sessions (today and the last `days` days) that started and still lack a report.
export function sessionsToReport(db: Db, instructorId: string | null, days = 7): Session[] {
  const d = today(db)
  const from = addDays(d, -days)
  return db.sessions
    .filter((s) => (!instructorId || s.instructorId === instructorId) && s.status !== "cancelled" && s.date >= from && s.date <= d)
    .filter((s) => minutesUntil(db.settings.demoNow, s.date, s.start) <= 0)
    .filter((s) => !reportOf(db, s.id) && reportBookings(db, s.id).length > 0)
    .sort((a, b) => `${b.date}${b.start}`.localeCompare(`${a.date}${a.start}`))
}

// ---- permissions ------------------------------------------------------------------------------

export function canReport(db: Db, actor: Actor, session: Pick<Session, "instructorId">): boolean {
  if (canHandleMoney(actor)) return true
  if (actor.role !== "instructor") return false
  if (!instructorCan(db, "canReportOutcome")) return false
  const u = db.staff.find((x) => x.id === actor.id)
  return !!u?.instructorId && u.instructorId === session.instructorId
}

// ---- writes -----------------------------------------------------------------------------------

export function reportOutcome(db: Db, actor: Actor, sessionId: string, input: ReportInput): Result<LessonReport> {
  const s = db.sessions.find((x) => x.id === sessionId)
  if (!s || s.status === "cancelled") return fail("session.notFound")
  const gate = instructorGate(db, actor, "canReportOutcome")
  if (!gate.ok) return gate
  if (!canReport(db, actor, s)) return fail("common.forbidden")
  if (minutesUntil(db.settings.demoNow, s.date, s.start) > 0) return fail("lr.notStarted")
  const actualMin = Math.round(Number(input.actualMin))
  if (!Number.isFinite(actualMin) || actualMin < 1 || actualMin > s.durationMin) return fail("lr.actualInvalid", { max: s.durationMin })
  const taught = (input.taught ?? "").trim()
  const topics = [...new Set((input.topics ?? []).map((x) => x.trim()).filter(Boolean))]
  if (!taught && topics.length === 0) return fail("lr.contentRequired")
  const allowed = new Set(sessionParticipants(db, s.id))
  const levelSuggestions: ReportInput["levelSuggestions"] = []
  for (const l of input.levelSuggestions ?? []) {
    if (!allowed.has(l.clientId)) return fail("lr.notParticipant")
    if (!levelSuggestions.some((x) => x.clientId === l.clientId)) levelSuggestions.push({ clientId: l.clientId, level: l.level })
  }

  const existing = reportOf(db, s.id)
  if (existing) {
    if (existing.status === "confirmed") return fail("lr.alreadyConfirmed")
    Object.assign(existing, { actualMin, taught, topics, levelSuggestions, reportedBy: actor.id, reportedAt: stamp(db) })
    return ok(existing)
  }
  const r: LessonReport = {
    id: uid("lr"),
    sessionId: s.id,
    reportedBy: actor.id,
    reportedAt: stamp(db),
    actualMin,
    taught,
    topics,
    levelSuggestions,
    status: "reported",
    confirmedBy: null,
    confirmedAt: null,
    adjustments: [],
  }
  db.lessonReports.push(r)
  if (actualMin < s.durationMin) {
    notify(db, { channel: "app", audience: "reception", to: s.baseId, subject: "notif.lessonShort", body: `${s.date} ${s.start} · ${actualMin}/${s.durationMin} мин`, refId: r.id })
  }
  return ok(r)
}

export interface ConfirmOptions {
  acceptLevels?: string[] // client ids whose level suggestion is accepted; default: all
}

// Reception / manager: fixes the final amount per booking and settles the difference.
export function confirmReport(
  db: Db,
  actor: Actor,
  reportId: string,
  finals: { bookingId: string; final: number }[],
  opts: ConfirmOptions = {},
): Result<LessonReport> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const r = db.lessonReports.find((x) => x.id === reportId)
  if (!r) return fail("lr.notFound")
  if (r.status === "confirmed") return fail("lr.alreadyConfirmed")
  const s = db.sessions.find((x) => x.id === r.sessionId)
  if (!s || s.status === "cancelled") return fail("session.notFound")

  const proposals = proposeFinals(db, r.id)
  for (const f of finals) {
    const p = proposals.find((x) => x.booking.id === f.bookingId)
    if (!p) return fail("lr.bookingNotInSession")
    if (!Number.isFinite(f.final) || f.final < 0 || money(f.final) > p.original) return fail("lr.finalInvalid", { code: p.booking.code })
  }

  const adjustments: LessonReport["adjustments"] = []
  for (const p of proposals) {
    const b = p.booking
    const asked = finals.find((x) => x.bookingId === b.id)
    const final = p.mode === "package" || p.mode === "free" ? p.original : money(asked ? asked.final : p.proposed)
    adjustments.push({ bookingId: b.id, original: p.original, final })
    const diff = money(p.original - final)
    if (diff <= 0) continue
    const label = `Корекция след урок ${b.code} (${r.actualMin}/${s.durationMin} мин)`
    // Reduce what is still unpaid first, the rest (already paid) comes back as credit.
    const unpaid = money(lessonLines(db, b.id).filter((e) => !e.paymentId).reduce((n, e) => n + e.amount, 0))
    const cut = Math.min(diff, Math.max(0, unpaid))
    if (cut > 0) addTabEntry(db, { clientId: b.clientId, baseId: b.baseId, source: "lesson", description: label, amount: -cut, refId: b.id })
    const back = money(diff - cut)
    if (back > 0) grantCredit(db, b.clientId, back, label)
  }

  if (s.status === "scheduled") {
    const done = completeSession(db, actor, s.id)
    if (!done.ok) return done
  }
  const accept = opts.acceptLevels ? new Set(opts.acceptLevels) : null
  for (const l of r.levelSuggestions) {
    if (accept && !accept.has(l.clientId)) continue
    if (clientOf(db, l.clientId)) setLevel(db, actor, l.clientId, s.sportId, l.level)
  }

  r.status = "confirmed"
  r.confirmedBy = actor.id
  r.confirmedAt = stamp(db)
  r.adjustments = adjustments

  for (const a of adjustments) {
    const b = db.bookings.find((x) => x.id === a.bookingId)!
    const body = a.final < a.original ? `${b.code} · ${r.actualMin} мин · €${a.original.toFixed(2)} → €${a.final.toFixed(2)}` : `${b.code} · ${r.actualMin} мин`
    notify(db, { channel: "email", audience: "client", to: b.clientId, subject: "email.lessonReport", body, refId: r.id })
  }
  return ok(r)
}

// ---- demo data --------------------------------------------------------------------------------

// A few reports for the demo: yesterday's and this morning's lessons reported but not confirmed
// (one 90-minute lesson cut to 60), and older ones already confirmed. Uses the demo clock.
export function seedLessonReports(db: Db): void {
  const savedNow = db.settings.demoNow
  const d0 = today(db)
  const rec = (baseId: string): Actor => (baseId === "silistar" ? { role: "reception", id: "st-rec-silistar", name: "Петър" } : { role: "reception", id: "st-rec-perla", name: "Виктория" })
  const insActor = (s: Session): Actor => {
    const u = db.staff.find((x) => x.instructorId === s.instructorId)
    return u ? { role: "instructor", id: u.id, name: u.name } : rec(s.baseId)
  }
  const withBookings = (date: string) =>
    db.sessions
      .filter((s) => s.date === date && s.status !== "cancelled" && reportBookings(db, s.id).length > 0 && !reportOf(db, s.id))
      .sort((a, b) => `${a.start}${a.id}`.localeCompare(`${b.start}${b.id}`))
  const TAUGHT = [
    { text: "Стойка на дъската на пясъка, гребане и първи изправяния в бялата пяна.", topics: ["stance", "paddling", "popup", "safety"] },
    { text: "Хващане на вълна по-рано, баланс при изправяне, правила на линията.", topics: ["catching", "balance", "etiquette"] },
    { text: "Завои надясно и наляво, работа с погледа и тежестта.", topics: ["turns", "balance"] },
    { text: "Дишане и баланс на дъската, спокойно темпо.", topics: ["balance", "theory"] },
  ]
  const report = (s: Session, actualMin: number, i: number, levelUp = false): LessonReport | null => {
    db.settings.demoNow = `${s.date}T${fromMin(Math.min(23 * 60 + 59, toMin(s.start) + s.durationMin))}`
    if (s.date === d0 && db.settings.demoNow > savedNow) db.settings.demoNow = savedNow
    const t = TAUGHT[i % TAUGHT.length]!
    const first = sessionParticipants(db, s.id)[0]
    const levelSuggestions = levelUp && first && s.level !== "advanced" ? [{ clientId: first, level: (s.level === "beginner" ? "intermediate" : "advanced") as Level }] : []
    const res = reportOutcome(db, insActor(s), s.id, { actualMin, taught: t.text, topics: t.topics, levelSuggestions })
    return res.ok ? res.value : null
  }

  // Already confirmed: three days ago and two days ago (one cut short → credit back).
  let i = 0
  for (const back of [3, 2]) {
    const day = addDays(d0, -back)
    for (const s of withBookings(day).slice(0, 3)) {
      const short = back === 2 && i % 3 === 1
      const r = report(s, short ? s.durationMin - 15 : s.durationMin, i++, i % 4 === 0)
      if (!r) continue
      db.settings.demoNow = `${day}T19:00`
      confirmReport(db, rec(s.baseId), r.id, proposeFinals(db, r.id).map((p) => ({ bookingId: p.booking.id, final: p.proposed })))
    }
  }

  // Waiting for confirmation: yesterday (incl. one 90 → 60 lesson) and this morning.
  const yesterday = withBookings(addDays(d0, -1))
  const long = yesterday.find((s) => s.durationMin === 90) ?? yesterday[0]
  if (long) report(long, long.durationMin === 90 ? 60 : Math.max(1, long.durationMin - 20), 3, true)
  for (const s of yesterday.filter((x) => x.id !== long?.id).slice(0, 2)) report(s, s.durationMin, i++, true)
  const morning = withBookings(d0).filter((s) => minutesUntil(savedNow, s.date, s.start) <= 0)
  for (const s of morning.slice(0, 2)) report(s, s.durationMin, i++)

  db.settings.demoNow = savedNow
}
