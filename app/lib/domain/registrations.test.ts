// app/lib/domain/registrations.test.ts
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { createClient, hasWaiver } from "./clients"
import { createStay } from "./stays"
import type { Actor } from "./core"
import { approveRegistration, demoSignature, linkRegistration, rejectRegistration, submitRegistration, suggestMatches, type RegistrationInput } from "./registrations"

const REC: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }
const INS: Actor = { role: "instructor", id: "st-ins-iva", name: "Ива" }
const SIG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

function input(over: Partial<RegistrationInput> = {}): RegistrationInput {
  return {
    firstName: "Ива",
    lastName: "Нова",
    email: "iva.nova@example.com",
    phone: "+359 888 777 666",
    birthDate: "1990-05-05",
    lang: "bg",
    baseId: "perla",
    stayFrom: "2026-07-14",
    stayTo: "2026-07-20",
    sports: ["surf"],
    level: "beginner",
    lessonsWanted: 4,
    notes: "",
    children: [{ firstName: "Мила", lastName: "Нова", birthDate: "2016-03-03" }],
    signature: SIG,
    waiverAccepted: true,
    ...over,
  }
}

describe("registrations", () => {
  let db: Db
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
  })

  it("validates the form and notifies reception", () => {
    expect(submitRegistration(db, input({ waiverAccepted: false })).ok).toBe(false)
    expect(submitRegistration(db, input({ signature: "" })).ok).toBe(false)
    expect(submitRegistration(db, input({ email: "bad" })).ok).toBe(false)
    expect(submitRegistration(db, input({ sports: [] })).ok).toBe(false)
    expect(submitRegistration(db, input({ stayTo: null })).ok).toBe(false)
    expect(submitRegistration(db, input({ children: [{ firstName: "Стар", lastName: "Х", birthDate: "1990-01-01" }] })).ok).toBe(false)
    const r = submitRegistration(db, input())
    expect(r.ok).toBe(true)
    expect(db.notifications.some((n) => n.audience === "reception" && n.subject === "reg.notif.new")).toBe(true)
    expect(submitRegistration(db, input({ email: "IVA.nova@example.com" })).ok).toBe(false) // duplicate pending
    expect(submitRegistration(db, input({ signature: demoSignature(1), email: "x@example.com" })).ok).toBe(true)
  })

  it("approve creates client, child, waivers, stay and levels — once", () => {
    const r = submitRegistration(db, input())
    if (!r.ok) throw new Error(r.error)
    expect(approveRegistration(db, INS, r.value.id).ok).toBe(false)
    const a = approveRegistration(db, REC, r.value.id)
    expect(a.ok).toBe(true)
    if (!a.ok) return
    const c = a.value.client
    const kid = db.clients.find((x) => x.parentId === c.id)
    expect(kid?.firstName).toBe("Мила")
    expect(hasWaiver(db, c.id) && hasWaiver(db, kid!.id)).toBe(true)
    expect(db.waivers.find((w) => w.clientId === kid!.id)?.kind).toBe("child")
    expect(db.stays.filter((s) => s.clientId === c.id)).toHaveLength(1)
    expect(c.levels.surf).toBe("beginner")
    expect(a.value.registration.status).toBe("approved")
    expect(db.notifications.some((n) => n.audience === "client" && n.to === c.id && n.subject === "reg.email.approved")).toBe(true)
    expect(approveRegistration(db, REC, r.value.id).ok).toBe(false)
    expect(rejectRegistration(db, REC, r.value.id, "x").ok).toBe(false)
  })

  it("approve refuses an e-mail that already has a profile; link attaches instead", () => {
    const ex = createClient(db, { firstName: "Ива", lastName: "Нова", email: "iva.nova@example.com", phone: "+359888777666", birthDate: "1990-05-05" })
    if (!ex.ok) throw new Error(ex.error)
    const r = submitRegistration(db, input())
    if (!r.ok) throw new Error(r.error)
    expect(suggestMatches(db, r.value)[0]?.reasons).toEqual(["email", "phone", "name"])
    const ap = approveRegistration(db, REC, r.value.id)
    expect(ap.ok || ap.error).toBe("reg.err.emailTaken")
    const l = linkRegistration(db, REC, r.value.id, ex.value.id)
    expect(l.ok).toBe(true)
    expect(db.clients.filter((c) => c.parentId === ex.value.id)).toHaveLength(1)
    expect(hasWaiver(db, ex.value.id)).toBe(true)
    expect(db.stays.some((s) => s.clientId === ex.value.id)).toBe(true)
    expect(db.registrations[0]!.status).toBe("linked")
    expect(linkRegistration(db, REC, r.value.id, ex.value.id).ok).toBe(false)
  })

  it("link merges the stay into one overlapping stay", () => {
    const ex = createClient(db, { firstName: "Ян", lastName: "Х", email: "yan@example.com", phone: "+359888777555", birthDate: "1980-05-05" })
    if (!ex.ok) throw new Error(ex.error)
    expect(createStay(db, REC, { clientId: ex.value.id, baseId: "perla", from: "2026-07-10", to: "2026-07-16", lessonsWanted: 2 }).ok).toBe(true)
    const r = submitRegistration(db, input({ email: "other@example.com", children: [] }))
    if (!r.ok) throw new Error(r.error)
    expect(linkRegistration(db, REC, r.value.id, ex.value.id).ok).toBe(true)
    expect(db.stays).toHaveLength(1)
    expect(db.stays[0]).toMatchObject({ from: "2026-07-10", to: "2026-07-20", lessonsWanted: 4 })
  })

  it("reject needs a note", () => {
    const r = submitRegistration(db, input({ children: [] }))
    if (!r.ok) throw new Error(r.error)
    expect(rejectRegistration(db, REC, r.value.id, " ").ok).toBe(false)
    expect(rejectRegistration(db, REC, r.value.id, "Дубликат").ok).toBe(true)
    expect(db.registrations[0]!.status).toBe("rejected")
    expect(db.clients).toHaveLength(0)
  })
})
