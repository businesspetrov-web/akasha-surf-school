// app/lib/domain/reports.ts
// Manager reports as pure aggregations over the Db: revenue by day / source / base (the same rules
// as the daily turnover — cash + online, refunds and credit excluded), most booked sports, load by
// weekday × hour, instructor load, expenses by category and the net result.
import type { BaseId, Booking, Db, Source, SportId } from "@/types/domain"
import { addDays, dateRange, toMin, weekday } from "@/lib/time"
import { money } from "./core"
import { bookingSpan } from "./availability"

export interface ReportFilter {
  from: string
  to: string
  baseId: BaseId | null
}

export type Preset = "week" | "month" | "season"

// This week = Monday–Sunday around `today`; this month = 1st–last; season = the configured season.
export function presetRange(preset: Preset, todayIso: string, seasonStart: string, seasonEnd: string): { from: string; to: string } {
  if (preset === "week") {
    const wd = weekday(todayIso) // 0 = Sunday
    const from = addDays(todayIso, -((wd + 6) % 7))
    return { from, to: addDays(from, 6) }
  }
  if (preset === "month") {
    const from = `${todayIso.slice(0, 7)}-01`
    const next = addDays(`${todayIso.slice(0, 7)}-28`, 4) // always in the next month
    return { from, to: addDays(`${next.slice(0, 7)}-01`, -1) }
  }
  return { from: seasonStart, to: seasonEnd }
}

const SOURCES: Source[] = ["lesson", "rental", "cafe", "coworking", "umbrella", "event", "insurance", "advance", "other"]

function days(f: ReportFilter): string[] {
  if (!f.from || !f.to || f.to < f.from) return []
  return dateRange(f.from, f.to)
}

function basesOf(db: Db, f: ReportFilter): BaseId[] {
  return f.baseId ? [f.baseId] : db.bases.map((b) => b.id)
}

export interface DayRevenue {
  date: string
  cash: number
  online: number
  total: number
}

// One pass over the payments of the period with the same rules as turnover(): refunded payments
// are excluded, credit is not revenue (money came in earlier), sources come from the paid tab lines.
interface Ledger {
  byDay: Map<string, { cash: number; online: number }>
  byBase: Map<BaseId, number>
  bySource: Partial<Record<Source, number>>
}

function ledger(db: Db, f: ReportFilter): Ledger {
  const tabById = new Map(db.tab.map((e) => [e.id, e]))
  const out: Ledger = { byDay: new Map(), byBase: new Map(), bySource: {} }
  for (const p of db.payments) {
    if (p.refunded || p.method === "credit" || p.date < f.from || p.date > f.to || (f.baseId && p.baseId !== f.baseId)) continue
    const d = out.byDay.get(p.date) ?? { cash: 0, online: 0 }
    const m = p.method === "cash" ? "cash" : "online"
    d[m] = money(d[m] + p.amount)
    out.byDay.set(p.date, d)
    out.byBase.set(p.baseId, money((out.byBase.get(p.baseId) ?? 0) + p.amount))
    for (const id of p.entryIds) {
      const e = tabById.get(id)
      if (e) out.bySource[e.source] = money((out.bySource[e.source] ?? 0) + e.amount)
    }
  }
  return out
}

function byDayOf(l: Ledger, f: ReportFilter): DayRevenue[] {
  return days(f).map((date) => {
    const d = l.byDay.get(date) ?? { cash: 0, online: 0 }
    return { date, cash: d.cash, online: d.online, total: money(d.cash + d.online) }
  })
}

function bySourceOf(l: Ledger): { source: Source; amount: number }[] {
  return SOURCES.map((source) => ({ source, amount: l.bySource[source] ?? 0 })).filter((x) => x.amount !== 0).sort((a, b) => b.amount - a.amount)
}

function byBaseOf(db: Db, l: Ledger, f: ReportFilter): { baseId: BaseId; amount: number }[] {
  return basesOf(db, f).map((baseId) => ({ baseId, amount: l.byBase.get(baseId) ?? 0 }))
}

export function revenueByDay(db: Db, f: ReportFilter): DayRevenue[] {
  return byDayOf(ledger(db, f), f)
}

export function revenueBySource(db: Db, f: ReportFilter): { source: Source; amount: number }[] {
  return bySourceOf(ledger(db, f))
}

export function revenueByBase(db: Db, f: ReportFilter): { baseId: BaseId; amount: number }[] {
  return byBaseOf(db, ledger(db, f), f)
}

// Bookings that count as demand: everything not cancelled, in the period and base.
function demand(db: Db, f: ReportFilter): Booking[] {
  return db.bookings.filter((b) => b.status !== "cancelled" && b.date >= f.from && b.date <= f.to && (!f.baseId || b.baseId === f.baseId))
}

export function topSports(db: Db, f: ReportFilter): { sportId: SportId; bookings: number; people: number }[] {
  const acc = new Map<SportId, { bookings: number; people: number }>()
  for (const b of demand(db, f)) {
    const a = acc.get(b.sportId) ?? { bookings: 0, people: 0 }
    a.bookings += 1
    a.people += b.kind === "rental" ? b.equipment[0]?.qty ?? b.seats : b.seats
    acc.set(b.sportId, a)
  }
  return [...acc.entries()].map(([sportId, v]) => ({ sportId, ...v })).sort((a, b) => b.people - a.people || b.bookings - a.bookings)
}

// People on the water per weekday (Mon..Sun) × started hour. A booking counts in every hour it covers.
export interface Heatmap {
  hours: number[]
  rows: { weekday: number; cells: number[] }[] // weekday 1 = Monday … 7 = Sunday
  max: number
  total: number
}

export function loadHeatmap(db: Db, f: ReportFilter): Heatmap {
  const open = Math.min(...db.bases.map((b) => toMin(b.open))) / 60
  const close = Math.max(...db.bases.map((b) => toMin(b.close))) / 60
  const hours = Array.from({ length: Math.max(0, Math.ceil(close) - Math.floor(open)) }, (_, i) => Math.floor(open) + i)
  const rows = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, cells: hours.map(() => 0) }))
  let total = 0
  for (const b of demand(db, f)) {
    const people = b.kind === "rental" ? b.equipment[0]?.qty ?? b.seats : b.seats
    const wd = ((weekday(b.date) + 6) % 7) + 1
    const [a, e] = bookingSpan(db, b)
    hours.forEach((h, i) => {
      if (a < (h + 1) * 60 && h * 60 < e) {
        rows[wd - 1]!.cells[i]! += people
        total += people
      }
    })
  }
  const max = Math.max(0, ...rows.flatMap((r) => r.cells))
  return { hours, rows, max, total }
}

export interface InstructorLoad {
  instructorId: string
  name: string
  lessons: number
  hours: number
  participants: number
  noShows: number
}

export function instructorLoad(db: Db, f: ReportFilter): InstructorLoad[] {
  const acc = new Map<string, InstructorLoad>()
  const bySession = new Map<string, Booking[]>()
  for (const b of db.bookings) if (b.sessionId) bySession.set(b.sessionId, [...(bySession.get(b.sessionId) ?? []), b])
  for (const s of db.sessions) {
    if (s.status === "cancelled" || s.date < f.from || s.date > f.to || (f.baseId && s.baseId !== f.baseId)) continue
    const ins = db.instructors.find((i) => i.id === s.instructorId)
    const a = acc.get(s.instructorId) ?? { instructorId: s.instructorId, name: ins?.name ?? s.instructorId, lessons: 0, hours: 0, participants: 0, noShows: 0 }
    a.lessons += 1
    a.hours = money(a.hours + s.durationMin / 60)
    for (const b of bySession.get(s.id) ?? []) {
      if (b.status === "cancelled") continue
      a.participants += b.seats
      if (b.status === "no_show") a.noShows += b.seats
    }
    acc.set(s.instructorId, a)
  }
  return [...acc.values()].sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name))
}

export function expensesByCategory(db: Db, f: ReportFilter): { category: string; amount: number }[] {
  const acc = new Map<string, number>()
  for (const e of db.expenses) {
    if (e.date < f.from || e.date > f.to || (f.baseId && e.baseId !== f.baseId)) continue
    acc.set(e.category, money((acc.get(e.category) ?? 0) + e.amount))
  }
  return [...acc.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount)
}

export interface ReportSummary {
  filter: ReportFilter
  revenue: number
  cash: number
  online: number
  expenses: number
  net: number
  byDay: DayRevenue[]
  bySource: { source: Source; amount: number }[]
  byBase: { baseId: BaseId; amount: number }[]
  sports: { sportId: SportId; bookings: number; people: number }[]
  heat: Heatmap
  instructors: InstructorLoad[]
  expenseCats: { category: string; amount: number }[]
}

export function buildReport(db: Db, f: ReportFilter): ReportSummary {
  const l = ledger(db, f)
  const byDay = byDayOf(l, f)
  const expenseCats = expensesByCategory(db, f)
  const revenue = money(byDay.reduce((s, d) => s + d.total, 0))
  const expenses = money(expenseCats.reduce((s, c) => s + c.amount, 0))
  return {
    filter: f,
    revenue,
    cash: money(byDay.reduce((s, d) => s + d.cash, 0)),
    online: money(byDay.reduce((s, d) => s + d.online, 0)),
    expenses,
    net: money(revenue - expenses),
    byDay,
    bySource: bySourceOf(l),
    byBase: byBaseOf(db, l, f),
    sports: topSports(db, f),
    heat: loadHeatmap(db, f),
    instructors: instructorLoad(db, f),
    expenseCats,
  }
}
