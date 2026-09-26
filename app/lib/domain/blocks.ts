// app/lib/domain/blocks.ts
// Blocking time at a base (bad weather, maintenance…): only reception (at its own base) and the
// manager; a full block of the base, optionally only some sports; with a reason. Bookings already in
// the window are NOT touched — they are listed so reception can handle them manually.
import type { BaseId, Booking, Db, Result, SlotBlock, SportId } from "@/types/domain"
import { uid } from "@/lib/ids"
import { toMin } from "@/lib/time"
import { baseOf, fail, ok, type Actor } from "./core"
import { bookingOverlaps } from "./schedule"

export interface BlockInput {
  baseId: BaseId
  date: string
  start: string
  end: string
  sports: SportId[] // empty = every sport
  reason: string
}

function canBlock(db: Db, actor: Actor, baseId: BaseId): boolean {
  if (actor.role === "manager") return true
  if (actor.role !== "reception") return false
  const me = db.staff.find((u) => u.id === actor.id)
  return !me?.baseId || me.baseId === baseId
}

export function validateBlock(db: Db, input: BlockInput): Result<true> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return fail("block.badTime")
  if (!/^\d{2}:\d{2}$/.test(input.start) || !/^\d{2}:\d{2}$/.test(input.end)) return fail("block.badTime")
  const base = baseOf(db, input.baseId)
  const [a, e] = [toMin(input.start), toMin(input.end)]
  if (a >= e || a < toMin(base.open) || e > toMin(base.close)) return fail("block.badTime", { open: base.open, close: base.close })
  if (!input.reason.trim()) return fail("block.reasonRequired")
  return ok(true)
}

// Active bookings (lessons and rentals) that fall into the window of a block.
export function affectedByBlock(db: Db, input: Pick<BlockInput, "baseId" | "date" | "start" | "end" | "sports">): Booking[] {
  const base = baseOf(db, input.baseId)
  const [from, to] = [toMin(input.start), toMin(input.end)]
  return db.bookings
    .filter(
      (b) =>
        b.baseId === input.baseId &&
        b.date === input.date &&
        b.status === "booked" &&
        (input.sports.length === 0 || input.sports.includes(b.sportId)) &&
        bookingOverlaps(b, from, to, toMin(base.close)),
    )
    .sort((a, b) => a.start.localeCompare(b.start))
}

export function createBlock(db: Db, actor: Actor, input: BlockInput): Result<{ block: SlotBlock; affected: Booking[] }> {
  if (!canBlock(db, actor, input.baseId)) return fail("common.forbidden")
  const v = validateBlock(db, input)
  if (!v.ok) return v
  const block: SlotBlock = {
    id: uid("blk"),
    baseId: input.baseId,
    date: input.date,
    start: input.start,
    end: input.end,
    kind: "block",
    sports: [...new Set(input.sports)],
    equipment: [],
    reason: input.reason.trim(),
    createdBy: actor.id,
  }
  db.blocks.push(block)
  return ok({ block, affected: affectedByBlock(db, input) })
}

// Only plain blocks are removed here; camps are managed with their equipment elsewhere.
export function removeBlock(db: Db, actor: Actor, blockId: string): Result<SlotBlock> {
  const block = db.blocks.find((b) => b.id === blockId)
  if (!block || block.kind !== "block") return fail("block.notFound")
  if (!canBlock(db, actor, block.baseId)) return fail("common.forbidden")
  db.blocks = db.blocks.filter((b) => b.id !== blockId)
  return ok(block)
}
