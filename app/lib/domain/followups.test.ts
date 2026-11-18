// app/lib/domain/followups.test.ts
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { createClient } from "./clients"
import type { Actor } from "./core"
import { canDeleteFollowUp, completeFollowUp, createFollowUp, deleteFollowUp, followUpBuckets, followUpsDue, reopenFollowUp, seedFollowUps } from "./followups"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const OTHER: Actor = { role: "reception", id: "st-rec-silistar", name: "Петър" }
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани" }
const CLIENT: Actor = { role: "client", id: "c", name: "Клиент" }

describe("follow-ups", () => {
  let db: Db
  let clientId: string
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
    const c = createClient(db, { firstName: "Мария", lastName: "Тест", email: "m@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
    if (!c.ok) throw new Error(c.error)
    clientId = c.value.id
  })

  it("staff create a task; title, client and a valid due date are required", () => {
    const f = createFollowUp(db, RECEPTION, { clientId, title: "  Обаждане за пакет  ", due: "2026-07-16", assignedTo: "st-rec-perla" })
    expect(f).toMatchObject({ ok: true, value: { title: "Обаждане за пакет", assignedTo: "st-rec-perla", done: false, createdBy: "st-rec-perla" } })
    expect(createFollowUp(db, RECEPTION, { clientId, title: " ", due: "2026-07-16" })).toMatchObject({ ok: false, error: "fu.err.title" })
    expect(createFollowUp(db, RECEPTION, { clientId: "nope", title: "x", due: "2026-07-16" })).toMatchObject({ ok: false, error: "fu.err.client" })
    expect(createFollowUp(db, RECEPTION, { clientId, title: "x", due: "16.07" })).toMatchObject({ ok: false, error: "fu.err.due" })
    expect(createFollowUp(db, RECEPTION, { clientId, title: "x", due: "2026-07-16", assignedTo: "ghost" })).toMatchObject({ ok: false, error: "fu.err.assignee" })
    expect(createFollowUp(db, CLIENT, { clientId, title: "x", due: "2026-07-16" })).toMatchObject({ ok: false, error: "common.forbidden" })
    expect(db.followUps).toHaveLength(1)
  })

  it("the assignee is optional", () => {
    const f = createFollowUp(db, RECEPTION, { clientId, title: "x", due: "2026-07-16" })
    expect(f.ok && f.value.assignedTo).toBe(null)
  })

  it("complete and reopen", () => {
    const f = createFollowUp(db, RECEPTION, { clientId, title: "x", due: "2026-07-15" })
    if (!f.ok) throw new Error(f.error)
    expect(completeFollowUp(db, OTHER, f.value.id)).toMatchObject({ ok: true, value: { done: true, doneAt: "2026-07-15T09:30:00" } })
    expect(completeFollowUp(db, OTHER, f.value.id)).toMatchObject({ ok: false, error: "fu.err.alreadyDone" })
    expect(reopenFollowUp(db, RECEPTION, f.value.id)).toMatchObject({ ok: true, value: { done: false, doneAt: null } })
    expect(reopenFollowUp(db, RECEPTION, f.value.id)).toMatchObject({ ok: false, error: "fu.err.notDone" })
  })

  it("only the creator or a manager may delete", () => {
    const f = createFollowUp(db, RECEPTION, { clientId, title: "x", due: "2026-07-15" })
    const g = createFollowUp(db, RECEPTION, { clientId, title: "y", due: "2026-07-15" })
    if (!f.ok || !g.ok) throw new Error()
    expect(canDeleteFollowUp(OTHER, f.value)).toBe(false)
    expect(deleteFollowUp(db, OTHER, f.value.id)).toMatchObject({ ok: false, error: "fu.err.deleteForbidden" })
    expect(deleteFollowUp(db, RECEPTION, f.value.id).ok).toBe(true)
    expect(deleteFollowUp(db, MANAGER, g.value.id).ok).toBe(true)
    expect(db.followUps).toHaveLength(0)
  })

  it("due = open tasks overdue or today, filterable by assignee; buckets split the rest", () => {
    const mk = (due: string, assignedTo: string | null = null): string => {
      const r = createFollowUp(db, RECEPTION, { clientId, title: due, due, assignedTo })
      if (!r.ok) throw new Error(r.error)
      return r.value.id
    }
    mk("2026-07-13", "st-rec-perla")
    mk("2026-07-15", "st-rec-silistar")
    mk("2026-07-20")
    const done = mk("2026-07-14")
    completeFollowUp(db, RECEPTION, done)
    expect(followUpsDue(db, "2026-07-15").map((f) => f.due)).toEqual(["2026-07-13", "2026-07-15"])
    expect(followUpsDue(db, "2026-07-15", "st-rec-perla").map((f) => f.due)).toEqual(["2026-07-13"])
    const b = followUpBuckets(db.followUps, "2026-07-15")
    expect([b.overdue.length, b.today.length, b.upcoming.length, b.done.length]).toEqual([1, 1, 1, 1])
  })

  it("the seed skips unknown clients and spreads tasks over all buckets", () => {
    const seeded = emptyDb()
    seedFollowUps(seeded)
    expect(seeded.followUps).toHaveLength(0)
    for (const id of ["cli-maria", "cli-john-miller", "cli-lucas-moreau", "cli-elena-dimitrova", "cli-georgi-ivanov", "cli-anna-schmidt", "cli-nikolay-petkov", "cli-sofia-rossi"]) {
      const c = createClient(seeded, { firstName: "A", lastName: id, email: `${id}@example.com`, phone: "+359888000111", birthDate: "1990-01-01" })
      if (!c.ok) throw new Error(c.error)
      c.value.id = id
    }
    seedFollowUps(seeded)
    const b = followUpBuckets(seeded.followUps, "2026-07-15")
    expect(seeded.followUps.length).toBeGreaterThanOrEqual(8)
    expect(b.overdue.length && b.today.length && b.upcoming.length && b.done.length).toBeTruthy()
  })
})
