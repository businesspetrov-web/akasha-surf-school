// app/lib/domain/clients.ts
// Client profiles, child sub-profiles, waivers, progress (levels), staff notes and GDPR deletion.
import type { Client, Db, Discount, Lang, Level, Result, SportId, Waiver } from "@/types/domain"
import { uid } from "@/lib/ids"
import { ageOn } from "@/lib/time"
import { canHandleMoney, clientOf, fail, isManager, ok, stamp, today, type Actor } from "./core"
import { balanceOf } from "./tab"
import { notify } from "./notify"
import { instructorGate } from "./access"

export const CHILD_AGE = 18
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface ClientInput {
  firstName: string
  lastName: string
  email: string
  phone: string
  birthDate: string
  weightKg?: number | null
  emergencyContact?: string
  lang?: Lang
  parentId?: string | null
}

export function validateClient(db: Db, c: ClientInput, isChild: boolean): Result<true> {
  if (!c.firstName.trim()) return fail("client.firstNameRequired")
  if (!c.lastName.trim()) return fail("client.lastNameRequired")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.birthDate)) return fail("client.birthDateRequired")
  if (c.birthDate > today(db)) return fail("client.birthDateFuture")
  if (!isChild) {
    if (!EMAIL.test(c.email.trim())) return fail("client.emailInvalid")
    if (c.phone.replace(/\D/g, "").length < 8) return fail("client.phoneInvalid")
    if (ageOn(c.birthDate, today(db)) < CHILD_AGE) return fail("client.adultOnly")
  } else if (ageOn(c.birthDate, today(db)) >= CHILD_AGE) {
    return fail("client.childUnder18")
  }
  if (c.weightKg !== undefined && c.weightKg !== null && !(c.weightKg > 0 && c.weightKg < 250)) return fail("client.weightInvalid")
  return ok(true)
}

export function createClient(db: Db, input: ClientInput): Result<Client> {
  const isChild = !!input.parentId
  const v = validateClient(db, input, isChild)
  if (!v.ok) return v
  if (!isChild && db.clients.some((c) => !c.deleted && !c.parentId && c.email.toLowerCase() === input.email.trim().toLowerCase())) {
    return fail("client.emailTaken")
  }
  const parent = isChild ? clientOf(db, input.parentId) : undefined
  if (isChild && !parent) return fail("client.notFound")
  const c: Client = {
    id: uid("cli"),
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    email: isChild ? (parent?.email ?? "") : input.email.trim(),
    phone: isChild ? (parent?.phone ?? "") : input.phone.trim(),
    birthDate: input.birthDate,
    weightKg: input.weightKg ?? null,
    emergencyContact: input.emergencyContact?.trim() ?? "",
    lang: input.lang ?? db.settings.defaultLang ?? "bg",
    parentId: input.parentId ?? null,
    levels: {},
    notes: [],
    noShows: 0,
    discount: null,
    createdAt: stamp(db),
    deleted: false,
  }
  db.clients.push(c)
  return ok(c)
}

export function updateClient(db: Db, actor: Actor, id: string, patch: Partial<ClientInput>): Result<Client> {
  const c = clientOf(db, id)
  if (!c) return fail("client.notFound")
  if (actor.role === "client" && actor.id !== id && c.parentId !== actor.id) return fail("common.forbidden")
  const merged: ClientInput = { ...c, ...patch, parentId: c.parentId }
  const v = validateClient(db, merged, !!c.parentId)
  if (!v.ok) return v
  Object.assign(c, {
    firstName: merged.firstName.trim(),
    lastName: merged.lastName.trim(),
    email: merged.email.trim(),
    phone: merged.phone.trim(),
    birthDate: merged.birthDate,
    weightKg: merged.weightKg ?? null,
    emergencyContact: merged.emergencyContact?.trim() ?? "",
    lang: merged.lang ?? c.lang,
  })
  return ok(c)
}

export function childrenOf(db: Db, parentId: string): Client[] {
  return db.clients.filter((c) => c.parentId === parentId && !c.deleted)
}

export function hasWaiver(db: Db, clientId: string): boolean {
  return db.waivers.some((w) => w.clientId === clientId && w.season === db.settings.season)
}

export function missingWaivers(db: Db, clientIds: string[]): string[] {
  return clientIds.filter((id) => !hasWaiver(db, id))
}

// Adults sign their own; a child's waiver is signed by the parent. Signed once per season, same
// text for every sport, in BG or EN. The client can never delete it.
export function signWaiver(db: Db, actor: Actor, clientId: string, lang: Lang): Result<Waiver> {
  const c = clientOf(db, clientId)
  if (!c) return fail("client.notFound")
  if (actor.role === "client" && actor.id !== clientId && c.parentId !== actor.id) return fail("common.forbidden")
  if (hasWaiver(db, clientId)) return fail("waiver.alreadySigned")
  const w: Waiver = {
    id: uid("wvr"),
    clientId,
    season: db.settings.season,
    kind: c.parentId ? "child" : "adult",
    signedAt: stamp(db),
    signedBy: c.parentId ? c.parentId : clientId,
    lang,
  }
  db.waivers.push(w)
  return ok(w)
}

// Progress is separate from billing: only the instructor (or the team) moves a level.
export function setLevel(db: Db, actor: Actor, clientId: string, sportId: SportId, level: Level): Result<Client> {
  if (actor.role === "client") return fail("common.forbidden")
  if (actor.role === "instructor") {
    const access = instructorGate(db, actor, "canSetLevels")
    if (!access.ok) return access
  }
  const c = clientOf(db, clientId)
  if (!c) return fail("client.notFound")
  c.levels[sportId] = level
  return ok(c)
}

export function addNote(db: Db, actor: Actor, clientId: string, text: string): Result<Client> {
  if (actor.role === "client") return fail("common.forbidden")
  const c = clientOf(db, clientId)
  if (!c) return fail("client.notFound")
  if (!text.trim()) return fail("client.noteEmpty")
  c.notes.unshift({ id: uid("nt"), at: stamp(db), author: actor.name, text: text.trim() })
  return ok(c)
}

// A standing discount on the profile: applies to every new price, online too, indefinitely.
export function setDiscount(db: Db, actor: Actor, clientId: string, d: Discount | null): Result<Client> {
  if (!canHandleMoney(actor)) return fail("common.forbidden")
  const c = clientOf(db, clientId)
  if (!c) return fail("client.notFound")
  if (d && (!(d.value > 0) || (d.kind === "percent" && d.value > 100))) return fail("tab.discountPositive")
  c.discount = d
  return ok(c)
}

// GDPR: without a debt the profile is deleted (anonymised) at once. With a debt, only the manager
// can, and the client is told. Waivers are kept for 5 years regardless.
export function gdprDelete(db: Db, actor: Actor, clientId: string): Result<Client> {
  const c = clientOf(db, clientId)
  if (!c) return fail("client.notFound")
  if (actor.role === "client" && actor.id !== clientId) return fail("common.forbidden")
  if (actor.role === "instructor") return fail("common.forbidden")
  const due = balanceOf(db, clientId).due
  if (due > 0 && !isManager(actor)) return fail("gdpr.hasDebt", { due: due.toFixed(2) })
  if (due > 0) {
    notify(db, { channel: "email", audience: "client", to: c.email, subject: "email.gdprWithDebt", body: `€${due.toFixed(2)}`, refId: c.id })
  }
  notify(db, { channel: "email", audience: "client", to: c.email, subject: "email.gdprDeleted", body: "", refId: c.id })
  for (const kid of childrenOf(db, c.id)) anonymise(kid)
  anonymise(c)
  return ok(c)
}

function anonymise(c: Client): void {
  c.deleted = true
  c.firstName = "Изтрит"
  c.lastName = "клиент"
  c.email = ""
  c.phone = ""
  c.emergencyContact = ""
  c.weightKg = null
  c.notes = []
}

export function searchClients(db: Db, q: string): Client[] {
  const s = q.trim().toLowerCase()
  const digits = s.replace(/\D/g, "")
  return db.clients.filter((c) => {
    if (c.deleted) return false
    if (!s) return true
    const name = `${c.firstName} ${c.lastName}`.toLowerCase()
    return name.includes(s) || c.email.toLowerCase().includes(s) || (digits.length >= 3 && c.phone.replace(/\D/g, "").includes(digits))
  })
}
