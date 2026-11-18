// app/lib/domain/followups.ts
// Follow-up tasks on a client ("call back about the package", "send the photos"): staff create them
// with a due date and an optional assignee, tick them off, reopen or delete them. Plus the read
// helpers for /staff/followups, the client profile and the dashboard, and the demo seed.
import type { Db, FollowUp, Result } from "@/types/domain"
import { uid } from "@/lib/ids"
import { addDays } from "@/lib/time"
import { clientOf, fail, isManager, isStaff, ok, stamp, type Actor } from "./core"

export const FOLLOWUP_TITLE_MAX = 160

export interface FollowUpInput {
  clientId: string
  title: string
  due: string // YYYY-MM-DD
  assignedTo?: string | null // staff user id
}

const isDate = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`))

// Validation shared by the form (to disable the submit) and createFollowUp.
export function validateFollowUp(db: Db, actor: Actor, input: FollowUpInput): Result<true> {
  if (!isStaff(actor)) return fail("common.forbidden")
  if (!clientOf(db, input.clientId)) return fail("fu.err.client")
  const title = input.title.trim()
  if (!title) return fail("fu.err.title")
  if (title.length > FOLLOWUP_TITLE_MAX) return fail("fu.err.titleLong", { n: FOLLOWUP_TITLE_MAX })
  if (!isDate(input.due)) return fail("fu.err.due")
  if (input.assignedTo && !db.staff.some((s) => s.id === input.assignedTo)) return fail("fu.err.assignee")
  return ok(true)
}

export function createFollowUp(db: Db, actor: Actor, input: FollowUpInput): Result<FollowUp> {
  const v = validateFollowUp(db, actor, input)
  if (!v.ok) return v
  const f: FollowUp = {
    id: uid("fu"),
    clientId: input.clientId,
    title: input.title.trim(),
    due: input.due,
    assignedTo: input.assignedTo || null,
    done: false,
    doneAt: null,
    createdBy: actor.id,
    createdAt: stamp(db),
  }
  db.followUps.push(f)
  return ok(f)
}

function find(db: Db, id: string): FollowUp | undefined {
  return db.followUps.find((f) => f.id === id)
}

export function completeFollowUp(db: Db, actor: Actor, id: string): Result<FollowUp> {
  if (!isStaff(actor)) return fail("common.forbidden")
  const f = find(db, id)
  if (!f) return fail("fu.err.notFound")
  if (f.done) return fail("fu.err.alreadyDone")
  f.done = true
  f.doneAt = stamp(db)
  return ok(f)
}

export function reopenFollowUp(db: Db, actor: Actor, id: string): Result<FollowUp> {
  if (!isStaff(actor)) return fail("common.forbidden")
  const f = find(db, id)
  if (!f) return fail("fu.err.notFound")
  if (!f.done) return fail("fu.err.notDone")
  f.done = false
  f.doneAt = null
  return ok(f)
}

// Only the member of staff who created the task, or a manager.
export function canDeleteFollowUp(actor: Actor | null, f: Pick<FollowUp, "createdBy">): boolean {
  return !!actor && isStaff(actor) && (isManager(actor) || f.createdBy === actor.id)
}

export function deleteFollowUp(db: Db, actor: Actor, id: string): Result<true> {
  const i = db.followUps.findIndex((f) => f.id === id)
  if (i < 0) return fail("fu.err.notFound")
  if (!canDeleteFollowUp(actor, db.followUps[i]!)) return fail("fu.err.deleteForbidden")
  db.followUps.splice(i, 1)
  return ok(true)
}

// ---- reads ------------------------------------------------------------------------------------

const byDue = (a: FollowUp, b: FollowUp): number => a.due.localeCompare(b.due) || a.createdAt.localeCompare(b.createdAt)

// Open tasks due on the date or earlier (overdue first), optionally only one assignee's. Tasks of
// deleted clients are left out.
export function followUpsDue(db: Db, date: string, assignedTo?: string | null): FollowUp[] {
  return db.followUps
    .filter((f) => !f.done && f.due <= date && (!assignedTo || f.assignedTo === assignedTo) && !!clientOf(db, f.clientId))
    .sort(byDue)
}

export interface FollowUpBuckets {
  overdue: FollowUp[]
  today: FollowUp[]
  upcoming: FollowUp[]
  done: FollowUp[]
}

export function followUpBuckets(list: FollowUp[], date: string): FollowUpBuckets {
  const open = list.filter((f) => !f.done).sort(byDue)
  return {
    overdue: open.filter((f) => f.due < date),
    today: open.filter((f) => f.due === date),
    upcoming: open.filter((f) => f.due > date),
    done: list.filter((f) => f.done).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? "")),
  }
}

export function clientFollowUps(db: Db, clientId: string): FollowUp[] {
  return db.followUps.filter((f) => f.clientId === clientId)
}

// ---- demo data --------------------------------------------------------------------------------

// ~8 realistic tasks around the demo day (Wed 15.07.2026): overdue, today, upcoming and done,
// assigned to the two receptions. Clients that do not exist in the db are skipped.
export function seedFollowUps(db: Db): void {
  const D = "2026-07-15"
  const rows: [clientId: string, title: string, dueOffset: number, assignedTo: string | null, createdBy: string, doneOffset: number | null][] = [
    ["cli-maria", "Обаждане за пакет 7 часа за Алекс — предложи отстъпка за второ дете", -2, "st-rec-perla", "st-rec-perla", null],
    ["cli-john-miller", "Send the lesson photos from Monday (WhatsApp)", -1, "st-rec-perla", "st-manager", null],
    ["cli-lucas-moreau", "Remind to sign the waiver before Thursday's lesson", 0, "st-rec-perla", "st-rec-perla", null],
    ["cli-elena-dimitrova", "Да провери размера на неопрена (M или S) преди групата в петък", 0, "st-rec-silistar", "st-rec-silistar", null],
    ["cli-georgi-ivanov", "Напомняне за неплатена сметка от миналата седмица", 1, "st-rec-perla", "st-manager", null],
    ["cli-anna-schmidt", "Ask for a Google review after the last lesson", 3, "st-rec-silistar", "st-rec-silistar", null],
    ["cli-nikolay-petkov", "Предложи уиндсърф за напреднали — нови дати през август", 5, null, "st-manager", null],
    ["cli-sofia-rossi", "Confirm the pick-up time for the diving trip", -3, "st-rec-perla", "st-rec-perla", -3],
    ["cli-maria", "Изпрати снимките от SUP йога", -4, "st-rec-perla", "st-rec-perla", -4],
  ]
  rows.forEach(([clientId, title, dueOffset, assignedTo, createdBy, doneOffset], i) => {
    if (!db.clients.some((c) => c.id === clientId && !c.deleted)) return
    const created = addDays(D, Math.min(dueOffset, 0) - 2)
    db.followUps.push({
      id: `fu-demo-${i + 1}`,
      clientId,
      title,
      due: addDays(D, dueOffset),
      assignedTo,
      done: doneOffset !== null,
      doneAt: doneOffset !== null ? `${addDays(D, doneOffset)}T17:10:00` : null,
      createdBy,
      createdAt: `${created}T10:${String(10 + i).padStart(2, "0")}:00`,
    })
  })
}

