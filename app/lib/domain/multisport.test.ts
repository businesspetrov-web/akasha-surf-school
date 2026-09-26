// app/lib/domain/multisport.test.ts
import { beforeEach, describe, expect, it } from "vitest"
import type { Db } from "@/types/domain"
import { emptyDb } from "@/data/seed"
import { createClient } from "./clients"
import type { Actor } from "./core"
import { addMultisportCheckin, multisportLocked, multisportUndoLeft, removeMultisportCheckin } from "./multisport"

const RECEPTION: Actor = { role: "reception", id: "st-rec-perla", name: "Виктория" }

describe("MultiSport check-ins", () => {
  let db: Db, clientId: string
  beforeEach(() => {
    db = emptyDb()
    db.settings.demoNow = "2026-07-15T09:30"
    const c = createClient(db, { firstName: "Тест", lastName: "Клиент", email: "t@example.com", phone: "+359888000111", birthDate: "1990-01-01" })
    if (!c.ok) throw new Error(c.error)
    clientId = c.value.id
  })

  it("a team member marks a client for one of the 4 MultiSport sports", () => {
    const r = addMultisportCheckin(db, RECEPTION, { clientId, sportId: "sup", baseId: "perla" })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value.name).toBe("Тест Клиент")
    expect(r.value.date).toBe("2026-07-15")
    expect(r.value.by).toBe("st-rec-perla")
    expect(db.multisport).toHaveLength(1)
  })

  it("accepts a free-text name when the person has no profile", () => {
    const r = addMultisportCheckin(db, RECEPTION, { clientId: null, name: "  Милена  Стоева ", sportId: "surf", baseId: "perla" })
    expect(r.ok).toBe(true)
    expect(addMultisportCheckin(db, RECEPTION, { clientId: null, name: "", sportId: "surf", baseId: "perla" })).toMatchObject({ ok: false, error: "ms.nameRequired" })
  })

  it("only the 4 MultiSport sports, only where they are offered", () => {
    expect(addMultisportCheckin(db, RECEPTION, { clientId, sportId: "yoga", baseId: "perla" })).toMatchObject({ ok: false, error: "ms.notMultisport" })
    expect(addMultisportCheckin(db, RECEPTION, { clientId, sportId: "windsurf", baseId: "silistar" })).toMatchObject({ ok: false, error: "avail.notAtBase" })
    const ms = db.sports.filter((s) => s.multisport).map((s) => s.id)
    expect(ms.sort()).toEqual(["kayak", "sup", "surf", "windsurf"])
  })

  it("once per day per person — also across bases and by name", () => {
    expect(addMultisportCheckin(db, RECEPTION, { clientId, sportId: "sup", baseId: "perla" }).ok).toBe(true)
    expect(addMultisportCheckin(db, RECEPTION, { clientId, sportId: "surf", baseId: "silistar" })).toMatchObject({ ok: false, error: "ms.oncePerDay" })
    expect(addMultisportCheckin(db, RECEPTION, { clientId: null, name: "тест клиент", sportId: "kayak", baseId: "perla" })).toMatchObject({ ok: false, error: "ms.oncePerDay" })
    db.settings.demoNow = "2026-07-16T09:30"
    expect(addMultisportCheckin(db, RECEPTION, { clientId, sportId: "surf", baseId: "perla" }).ok).toBe(true)
  })

  it("is placed by the team only", () => {
    const client: Actor = { role: "client", id: clientId, name: "Тест" }
    expect(addMultisportCheckin(db, client, { clientId, sportId: "sup", baseId: "perla" })).toMatchObject({ ok: false, error: "ms.staffOnly" })
  })

  it("can be deleted within 15 minutes, then it stays and is locked", () => {
    const a = addMultisportCheckin(db, RECEPTION, { clientId, sportId: "sup", baseId: "perla" })
    const b = addMultisportCheckin(db, RECEPTION, { clientId: null, name: "Гост Едно", sportId: "surf", baseId: "perla" })
    if (!a.ok || !b.ok) throw new Error("setup")
    db.settings.demoNow = "2026-07-15T09:40"
    expect(multisportUndoLeft(db, a.value)).toBe(5)
    expect(removeMultisportCheckin(db, RECEPTION, a.value.id).ok).toBe(true)
    expect(db.multisport.map((c) => c.id)).toEqual([b.value.id])
    db.settings.demoNow = "2026-07-15T09:45"
    expect(multisportLocked(db, b.value)).toBe(true)
    expect(removeMultisportCheckin(db, RECEPTION, b.value.id)).toMatchObject({ ok: false, error: "ms.locked" })
    expect(db.multisport).toHaveLength(1)
  })
})
