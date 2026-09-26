// app/lib/domain/core.ts
// Shared lookups and small helpers every domain file uses.
import type { Base, BaseId, Client, Db, EquipKind, EquipmentPool, Level, Result, Role, Sport, SportId, Tier } from "@/types/domain"
import { nowDate, nowTime } from "@/lib/time"
import { round2 } from "@/lib/utils"

export interface Actor {
  role: Role
  id: string // staff user id or client id
  name: string
}

export const SYSTEM: Actor = { role: "manager", id: "system", name: "system" }

export function ok<T>(value: T): Result<T> {
  return { ok: true, value }
}
export function fail<T = never>(error: string, params?: Record<string, string | number>): Result<T> {
  return { ok: false, error, params }
}

export const isStaff = (a: Actor): boolean => a.role !== "client"
export const isManager = (a: Actor): boolean => a.role === "manager"
export const canHandleMoney = (a: Actor): boolean => a.role === "manager" || a.role === "reception"

export function today(db: Db): string {
  return nowDate(db.settings.demoNow)
}
export function nowHm(db: Db): string {
  return nowTime(db.settings.demoNow)
}
// ISO-like timestamp of the prototype clock, used for createdAt / at fields.
export function stamp(db: Db): string {
  return `${db.settings.demoNow}:00`
}

export function sportOf(db: Db, id: SportId): Sport {
  const s = db.sports.find((x) => x.id === id)
  if (!s) throw new Error(`Unknown sport ${id}`)
  return s
}
export function baseOf(db: Db, id: BaseId): Base {
  const b = db.bases.find((x) => x.id === id)
  if (!b) throw new Error(`Unknown base ${id}`)
  return b
}
export function clientOf(db: Db, id: string | null | undefined): Client | undefined {
  if (!id) return undefined
  return db.clients.find((c) => c.id === id && !c.deleted)
}
export function clientName(db: Db, id: string | null | undefined): string {
  const c = id ? db.clients.find((x) => x.id === id) : undefined
  return c ? `${c.firstName} ${c.lastName}`.trim() : "—"
}

// Beginner equipment for beginners, the advanced pool for everybody else. Only boards are tiered.
export function tierFor(kind: EquipKind, level: Level, sport: Sport): Tier {
  if (!sport.tiered) return null
  if (kind === "windsurf_sail") return null
  return level === "beginner" ? "beginner" : "advanced"
}

export function poolFor(db: Db, baseId: BaseId, kind: EquipKind, tier: Tier): EquipmentPool | undefined {
  return db.pools.find((p) => p.baseId === baseId && p.kind === kind && p.tier === tier)
}

export function nextBookingCode(db: Db): string {
  db.counters.booking += 1
  return `AK-${db.counters.booking}`
}

export function money(n: number): number {
  return round2(n)
}

export function inSeason(db: Db, date: string): boolean {
  return date >= db.settings.seasonStart && date <= db.settings.seasonEnd
}
