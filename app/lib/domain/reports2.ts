// app/lib/domain/reports2.ts
// Release-2 reports (SchedulAI-inspired): finances (payments received vs outstanding, totals by
// method/channel, money on account, deposits held), activity & students (sessions by sport × level,
// distinct/new students, hours per instructor, group fill, no-show rate) and equipment & rentals
// (rentals per kind/tier, rental hours, pool utilisation, deposits, inventory in repair).
// Pure aggregations. Collections owned by other areas (deposits, inventory) are read defensively.
import type { BaseId, Booking, Db, Deposit, EquipKind, InventoryItem, Level, SportId, Tier } from "@/types/domain"
import { dateRange, toMin } from "@/lib/time"
import { money, today } from "./core"
import { bookingSpan } from "./availability"
import { balanceOf } from "./tab"
import { instructorLoad, type InstructorLoad, type ReportFilter } from "./reports"

const LEVELS: Level[] = ["beginner", "intermediate", "advanced"]

const inPeriod = (date: string, f: ReportFilter): boolean => date >= f.from && date <= f.to
const inBase = (baseId: BaseId, f: ReportFilter): boolean => !f.baseId || baseId === f.baseId

function deposits(db: Db): Deposit[] {
  return db.deposits ?? []
}
function inventory(db: Db): InventoryItem[] {
  return db.inventory ?? []
}

// ---- Finances --------------------------------------------------------------------------------

export type MethodKey = "cash" | "card" | "apple_pay" | "google_pay" | "online_other" | "credit"
export const METHOD_KEYS: MethodKey[] = ["cash", "card", "apple_pay", "google_pay", "online_other", "credit"]

export interface Finances {
  received: number // cash + online money that came in during the period (refunds excluded)
  creditUsed: number // paid from credit — not new money
  byMethod: { key: MethodKey; amount: number; count: number }[]
  outstanding: number // unpaid tab lines dated in the period (advances excluded)
  outstandingClients: number
  outstandingAnonymous: number // unpaid quick sales without a client
  onAccount: number // advances: clients whose balance is negative (all bases, current)
  onAccountClients: number
  depositsHeld: number // rental deposits still held (current) — not revenue
  depositsHeldCount: number
}

function methodKey(p: Db["payments"][number]): MethodKey {
  if (p.method === "cash") return "cash"
  if (p.method === "credit") return "credit"
  return p.channel ?? "online_other"
}

export function finances(db: Db, f: ReportFilter): Finances {
  const acc = new Map<MethodKey, { amount: number; count: number }>()
  for (const p of db.payments) {
    if (p.refunded || !inPeriod(p.date, f) || !inBase(p.baseId, f)) continue
    const k = methodKey(p)
    const a = acc.get(k) ?? { amount: 0, count: 0 }
    a.amount = money(a.amount + p.amount)
    a.count += 1
    acc.set(k, a)
  }
  const byMethod = METHOD_KEYS.map((key) => ({ key, amount: acc.get(key)?.amount ?? 0, count: acc.get(key)?.count ?? 0 }))
  const creditUsed = acc.get("credit")?.amount ?? 0
  const received = money(byMethod.filter((m) => m.key !== "credit").reduce((s, m) => s + m.amount, 0))

  let outstanding = 0
  let outstandingAnonymous = 0
  const debtors = new Set<string>()
  for (const e of db.tab) {
    if (e.paymentId || e.source === "advance" || !inPeriod(e.date, f) || !inBase(e.baseId, f)) continue
    outstanding += e.amount
    if (e.clientId) debtors.add(e.clientId)
    else outstandingAnonymous += e.amount
  }

  let onAccount = 0
  let onAccountClients = 0
  const withTab = new Set(db.tab.map((e) => e.clientId).filter((x): x is string => !!x))
  for (const id of withTab) {
    const due = balanceOf(db, id).due
    if (due < 0) {
      onAccount += -due
      onAccountClients += 1
    }
  }

  const held = deposits(db).filter((d) => d.status === "held" && inBase(d.baseId, f))
  return {
    received,
    creditUsed,
    byMethod,
    outstanding: money(outstanding),
    outstandingClients: debtors.size,
    outstandingAnonymous: money(outstandingAnonymous),
    onAccount: money(onAccount),
    onAccountClients,
    depositsHeld: money(held.reduce((s, d) => s + d.amount, 0)),
    depositsHeldCount: held.length,
  }
}

// ---- Activity & students ---------------------------------------------------------------------

export interface SessionMatrix {
  rows: { sportId: SportId; cells: Record<Level, number>; total: number }[]
  colTotals: Record<Level, number>
  total: number
}

export interface Activity {
  matrix: SessionMatrix
  students: number // distinct people taking lessons in the period
  newStudents: number // their first-ever lesson falls in the period
  instructors: InstructorLoad[]
  groupSessions: number
  avgGroupFill: number // % of groupMax, averaged over group sessions
  noShowRate: number // % of resolved lesson seats (completed + no-show) that were no-shows
  noShows: number
  resolvedSeats: number
}

const zeroLevels = (): Record<Level, number> => ({ beginner: 0, intermediate: 0, advanced: 0 })

export function sessionMatrix(db: Db, f: ReportFilter): SessionMatrix {
  const acc = new Map<SportId, Record<Level, number>>()
  const colTotals = zeroLevels()
  let total = 0
  for (const s of db.sessions) {
    if (s.status === "cancelled" || !inPeriod(s.date, f) || !inBase(s.baseId, f)) continue
    const row = acc.get(s.sportId) ?? zeroLevels()
    row[s.level] += 1
    acc.set(s.sportId, row)
    colTotals[s.level] += 1
    total += 1
  }
  const order = db.sports.map((s) => s.id)
  const rows = [...acc.entries()]
    .map(([sportId, cells]) => ({ sportId, cells, total: LEVELS.reduce((n, l) => n + cells[l], 0) }))
    .sort((a, b) => order.indexOf(a.sportId) - order.indexOf(b.sportId))
  return { rows, colTotals, total }
}

// The people in a lesson booking: registered participants by client id, guests by name, and the
// booking's client when no participant list was kept.
function studentKeys(b: Booking): string[] {
  const keys = b.participants.map((p) => (p.clientId ? `c:${p.clientId}` : `n:${p.name.trim().toLowerCase()}`)).filter((k) => k !== "n:")
  return keys.length ? keys : [`c:${b.clientId}`]
}

const ACTIVE: Booking["status"][] = ["booked", "completed", "no_show"]

export function activity(db: Db, f: ReportFilter): Activity {
  const lessons = db.bookings.filter((b) => b.kind === "lesson" && ACTIVE.includes(b.status))
  const firstSeen = new Map<string, string>()
  for (const b of lessons) {
    for (const k of studentKeys(b)) {
      const d = firstSeen.get(k)
      if (!d || b.date < d) firstSeen.set(k, b.date)
    }
  }
  const students = new Set<string>()
  let noShows = 0
  let resolvedSeats = 0
  for (const b of lessons) {
    if (!inPeriod(b.date, f) || !inBase(b.baseId, f)) continue
    for (const k of studentKeys(b)) students.add(k)
    if (b.status === "completed" || b.status === "no_show") resolvedSeats += b.seats
    if (b.status === "no_show") noShows += b.seats
  }
  const newStudents = [...students].filter((k) => {
    const d = firstSeen.get(k)
    return !!d && inPeriod(d, f)
  }).length

  const seatsBySession = new Map<string, number>()
  for (const b of lessons) if (b.sessionId) seatsBySession.set(b.sessionId, (seatsBySession.get(b.sessionId) ?? 0) + b.seats)
  const fills: number[] = []
  for (const s of db.sessions) {
    if (s.type !== "group" || s.status === "cancelled" || !inPeriod(s.date, f) || !inBase(s.baseId, f)) continue
    const max = db.sports.find((x) => x.id === s.sportId)?.groupMax ?? 0
    if (max > 0) fills.push(Math.min(1, (seatsBySession.get(s.id) ?? 0) / max))
  }
  return {
    matrix: sessionMatrix(db, f),
    students: students.size,
    newStudents,
    instructors: instructorLoad(db, f),
    groupSessions: fills.length,
    avgGroupFill: fills.length ? Math.round((fills.reduce((a, b) => a + b, 0) / fills.length) * 1000) / 10 : 0,
    noShowRate: resolvedSeats ? Math.round((noShows / resolvedSeats) * 1000) / 10 : 0,
    noShows,
    resolvedSeats,
  }
}

// ---- Equipment & rentals ---------------------------------------------------------------------

export interface RentalRow {
  kind: EquipKind
  tier: Tier
  rentals: number // bookings using this kind/tier
  items: number // pieces handed out
  hours: number // item-hours
}

export interface PoolUse {
  poolId: string
  baseId: BaseId
  kind: EquipKind
  tier: Tier
  qty: number
  usedHours: number // item-hours, rentals and lessons
  capacityHours: number // qty × opening hours × days
  utilisation: number // %
}

export interface Equipment {
  rentals: RentalRow[]
  rentalCount: number
  rentalHours: number
  pools: PoolUse[]
  deposits: {
    taken: { count: number; amount: number }
    refunded: { count: number; amount: number }
    retained: { count: number; amount: number }
    held: { count: number; amount: number }
  }
  repair: InventoryItem[]
  repairQty: number
}

export function equipment(db: Db, f: ReportFilter): Equipment {
  const poolById = new Map(db.pools.map((p) => [p.id, p]))
  const rows = new Map<string, RentalRow>()
  const usedByPool = new Map<string, number>()
  let rentalCount = 0
  let rentalHours = 0
  for (const b of db.bookings) {
    if (!ACTIVE.includes(b.status) || !inPeriod(b.date, f) || !inBase(b.baseId, f)) continue
    const [a, e] = bookingSpan(db, b)
    const h = Math.max(0, e - a) / 60
    if (b.kind === "rental") rentalCount += 1
    const seen = new Set<string>()
    for (const u of b.equipment) {
      usedByPool.set(u.poolId, (usedByPool.get(u.poolId) ?? 0) + u.qty * h)
      if (b.kind !== "rental") continue
      const pool = poolById.get(u.poolId)
      if (!pool) continue
      const key = `${pool.kind}|${pool.tier ?? ""}`
      const r = rows.get(key) ?? { kind: pool.kind, tier: pool.tier, rentals: 0, items: 0, hours: 0 }
      if (!seen.has(key)) r.rentals += 1
      seen.add(key)
      r.items += u.qty
      r.hours = money(r.hours + u.qty * h)
      rows.set(key, r)
      rentalHours += u.qty * h
    }
  }
  const nDays = f.from && f.to && f.from <= f.to ? dateRange(f.from, f.to).length : 0
  const pools: PoolUse[] = db.pools
    .filter((p) => inBase(p.baseId, f))
    .map((p) => {
      const base = db.bases.find((b) => b.id === p.baseId)
      const open = base ? Math.max(0, toMin(base.close) - toMin(base.open)) / 60 : 0
      const capacityHours = money(p.qty * open * nDays)
      const usedHours = money(usedByPool.get(p.id) ?? 0)
      return { poolId: p.id, baseId: p.baseId, kind: p.kind, tier: p.tier, qty: p.qty, usedHours, capacityHours, utilisation: capacityHours ? Math.round((usedHours / capacityHours) * 1000) / 10 : 0 }
    })

  const sum = (list: Deposit[]): { count: number; amount: number } => ({ count: list.length, amount: money(list.reduce((s, d) => s + d.amount, 0)) })
  const deps = deposits(db).filter((d) => inBase(d.baseId, f))
  const settledIn = (d: Deposit): boolean => !!d.settledAt && inPeriod(d.settledAt.slice(0, 10), f)
  const repair = inventory(db).filter((i) => i.condition === "repair" && inBase(i.baseId, f))
  const order = (r: RentalRow): string => `${r.kind}|${r.tier ?? ""}`
  return {
    rentals: [...rows.values()].sort((a, b) => b.items - a.items || order(a).localeCompare(order(b))),
    rentalCount,
    rentalHours: money(rentalHours),
    pools,
    deposits: {
      taken: sum(deps.filter((d) => inPeriod(d.takenAt.slice(0, 10), f))),
      refunded: sum(deps.filter((d) => d.status === "refunded" && settledIn(d))),
      retained: sum(deps.filter((d) => d.status === "retained" && settledIn(d))),
      held: sum(deps.filter((d) => d.status === "held")),
    },
    repair,
    repairQty: repair.reduce((s, i) => s + i.qty, 0),
  }
}

export interface Report2 {
  finances: Finances
  activity: Activity
  equipment: Equipment
  asOf: string
}

export function buildReport2(db: Db, f: ReportFilter): Report2 {
  return { finances: finances(db, f), activity: activity(db, f), equipment: equipment(db, f), asOf: today(db) }
}
