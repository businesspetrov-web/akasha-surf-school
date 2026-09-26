// app/lib/domain/multisport.ts
// MultiSport: the card is checked in MultiSport's own system on site; here the team only puts a
// mark (client + sport). Once per day per person, only the 4 MultiSport sports, placed by the team.
// A mark can be deleted within `settings.multisportUndoMinutes` (demo clock); after that it stays
// visible, greyed out, and can no longer be changed.
import type { BaseId, Db, MultisportCheckin, Result, SportId } from "@/types/domain"
import { uid } from "@/lib/ids"
import { minutesUntil } from "@/lib/time"
import { clientName, clientOf, fail, isStaff, ok, stamp, today, type Actor } from "./core"

export interface MultisportInput {
  clientId: string | null // a registered client, or null for a free-text name
  name?: string
  sportId: SportId
  baseId: BaseId
}

function normName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase()
}

// Minutes since the mark was placed, measured against the demo clock.
export function multisportAgeMin(db: Db, c: MultisportCheckin): number {
  return -minutesUntil(db.settings.demoNow, c.at.slice(0, 10), c.at.slice(11, 16))
}

// Minutes left in the undo window (0 = locked).
export function multisportUndoLeft(db: Db, c: MultisportCheckin): number {
  return Math.max(0, db.settings.multisportUndoMinutes - multisportAgeMin(db, c))
}

export function multisportLocked(db: Db, c: MultisportCheckin): boolean {
  return multisportUndoLeft(db, c) <= 0
}

// Has this person already been marked today (at any base)?
export function multisportToday(db: Db, who: { clientId: string | null; name: string }, date = today(db)): MultisportCheckin | undefined {
  const n = normName(who.name)
  return db.multisport.find((c) => c.date === date && ((who.clientId !== null && c.clientId === who.clientId) || (n !== "" && normName(c.name) === n)))
}

export function addMultisportCheckin(db: Db, actor: Actor, input: MultisportInput): Result<MultisportCheckin> {
  if (!isStaff(actor)) return fail("ms.staffOnly")
  const sport = db.sports.find((s) => s.id === input.sportId)
  if (!sport || !sport.multisport) return fail("ms.notMultisport")
  if (!sport.bases.includes(input.baseId)) return fail("avail.notAtBase")

  let name = (input.name ?? "").trim()
  if (input.clientId) {
    if (!clientOf(db, input.clientId)) return fail("client.notFound")
    name = clientName(db, input.clientId)
  }
  if (name.length < 2) return fail("ms.nameRequired")

  const dup = multisportToday(db, { clientId: input.clientId, name })
  if (dup) return fail("ms.oncePerDay", { at: dup.at.slice(11, 16) })

  const c: MultisportCheckin = {
    id: uid("ms"),
    clientId: input.clientId,
    name,
    sportId: input.sportId,
    baseId: input.baseId,
    date: today(db),
    at: stamp(db),
    by: actor.id,
  }
  db.multisport.push(c)
  return ok(c)
}

export function removeMultisportCheckin(db: Db, actor: Actor, id: string): Result<MultisportCheckin> {
  if (!isStaff(actor)) return fail("ms.staffOnly")
  const idx = db.multisport.findIndex((c) => c.id === id)
  if (idx < 0) return fail("ms.notFound")
  const c = db.multisport[idx]!
  if (multisportLocked(db, c)) return fail("ms.locked", { minutes: db.settings.multisportUndoMinutes })
  db.multisport.splice(idx, 1)
  return ok(c)
}
