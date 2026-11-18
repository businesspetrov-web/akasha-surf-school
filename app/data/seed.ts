// app/data/seed.ts
// Deterministic demo dataset: two weeks of a July high season around the demo clock
// (15.07.2026, 09:30). All activity is created through the real domain functions, so the seed can
// never contain a double booking or a tab that does not add up.
import type { BaseId, Client, Db, Level, SportId } from "@/types/domain"
import { BASES, buildPrices, buildSpots, INSTRUCTORS, MENU, POOLS, RENTAL_PRICES, SETTINGS, SPORTS, STAFF } from "./catalog"
import { addDays, fromMin, toMin } from "@/lib/time"
import type { Actor } from "@/lib/domain/core"
import { completeSession, createLessonBooking, createRental, markNoShow, returnRental } from "@/lib/domain/bookings"
import { createClient, signWaiver, setLevel } from "@/lib/domain/clients"
import { payBalance, sell } from "@/lib/domain/tab"
import { grantCredit } from "@/lib/domain/credits"
import { findSlots } from "@/lib/domain/availability"
import { seedRegistrations } from "@/lib/domain/registrations"
import { seedStays } from "@/lib/domain/stays"
import { seedFollowUps } from "@/lib/domain/followups"
import { seedLessonReports } from "@/lib/domain/lessonreports"
import { seedLedger } from "@/lib/domain/ledger"
import { seedInstructors } from "@/lib/domain/instructors"
import { seedInventory } from "@/lib/domain/inventory"

export const DB_VERSION = 5
export const DEMO_TODAY = "2026-07-15"
export const DEMO_CLIENT_ID = "cli-maria"

function rng(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function emptyDb(): Db {
  return {
    version: DB_VERSION,
    settings: { ...SETTINGS },
    bases: structuredClone(BASES),
    sports: structuredClone(SPORTS),
    pools: structuredClone(POOLS),
    instructors: structuredClone(INSTRUCTORS),
    staff: structuredClone(STAFF),
    clients: [],
    sessions: [],
    bookings: [],
    packages: [],
    credits: [],
    waivers: [],
    tab: [],
    payments: [],
    menu: structuredClone(MENU),
    spots: buildSpots(),
    umbrellaReservations: [],
    cowork: [],
    events: [],
    eventSignups: [],
    blocks: [],
    multisport: [],
    cashCloses: [],
    expenses: [],
    notifications: [],
    prices: buildPrices(),
    rentalPrices: structuredClone(RENTAL_PRICES),
    counters: { booking: 1000 },
    registrations: [],
    stays: [],
    availability: [],
    followUps: [],
    lessonReports: [],
    deposits: [],
    inventory: [],
    commissionCloses: [],
  }
}

const PEOPLE: [string, string, string, Level][] = [
  ["Георги", "Иванов", "1990-04-12", "beginner"],
  ["Елена", "Димитрова", "1995-08-30", "intermediate"],
  ["Николай", "Петков", "1987-01-22", "advanced"],
  ["Симона", "Георгиева", "1999-11-03", "beginner"],
  ["Даниел", "Христов", "1993-06-17", "intermediate"],
  ["Радослава", "Тодорова", "1985-02-09", "beginner"],
  ["Иван", "Костов", "2001-09-14", "beginner"],
  ["Теодора", "Маринова", "1997-05-25", "advanced"],
  ["Александър", "Василев", "1992-12-01", "beginner"],
  ["Кристина", "Янкова", "1988-03-19", "intermediate"],
  ["Мартина", "Колева", "2000-07-07", "beginner"],
  ["Стоян", "Добрев", "1983-10-28", "intermediate"],
  ["Весела", "Ненова", "1996-01-11", "beginner"],
  ["Пламен", "Русев", "1991-08-05", "advanced"],
  ["Цветелина", "Илиева", "1994-04-02", "beginner"],
  ["Борис", "Станев", "1989-06-23", "beginner"],
]
const FOREIGN: [string, string, string, Level][] = [
  ["John", "Miller", "1986-05-14", "beginner"],
  ["Anna", "Schmidt", "1998-02-27", "intermediate"],
  ["Lucas", "Moreau", "1991-09-09", "beginner"],
  ["Sofia", "Rossi", "1995-12-18", "advanced"],
]

function phone(r: () => number): string {
  return `+359 8${Math.floor(r() * 3) + 7}${Math.floor(r() * 9)} ${String(Math.floor(r() * 900) + 100)} ${String(Math.floor(r() * 900) + 100)}`
}

function translit(s: string): string {
  const map: Record<string, string> = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya" }
  return s.toLowerCase().split("").map((ch) => map[ch] ?? ch).join("")
}

const RECEPTION: Record<BaseId, Actor> = {
  perla: { role: "reception", id: "st-rec-perla", name: "Виктория Колева" },
  silistar: { role: "reception", id: "st-rec-silistar", name: "Петър Димов" },
}
const MANAGER: Actor = { role: "manager", id: "st-manager", name: "Ани Маринова" }

export function buildSeed(): Db {
  const db = emptyDb()
  const r = rng(20260715)
  const pick = <T>(xs: T[]): T => xs[Math.floor(r() * xs.length)]!
  db.settings.demoNow = "2026-06-20T10:00"

  // ---- Clients -------------------------------------------------------------------------------
  const maria = createClient(db, { firstName: "Мария", lastName: "Петрова", email: "maria.petrova@example.com", phone: "+359 888 123 456", birthDate: "1986-03-14", emergencyContact: "Иван Петров +359 888 654 321", weightKg: 62 })
  if (!maria.ok) throw new Error(maria.error)
  maria.value.id = DEMO_CLIENT_ID
  const alex = createClient(db, { firstName: "Алекс", lastName: "Петров", email: "", phone: "", birthDate: "2016-05-02", parentId: DEMO_CLIENT_ID })
  const ema = createClient(db, { firstName: "Ема", lastName: "Петрова", email: "", phone: "", birthDate: "2019-08-21", parentId: DEMO_CLIENT_ID })
  if (!alex.ok || !ema.ok) throw new Error("seed children")
  alex.value.id = "cli-alex"
  ema.value.id = "cli-ema"

  const clients: Client[] = [maria.value]
  for (const [i, [first, last, birth, level]] of [...PEOPLE, ...FOREIGN].entries()) {
    const foreign = i >= PEOPLE.length
    const res = createClient(db, {
      firstName: first,
      lastName: last,
      email: `${translit(first)}.${translit(last)}@example.com`,
      phone: foreign ? `+49 151 ${String(1000000 + Math.floor(r() * 8999999))}` : phone(r),
      birthDate: birth,
      lang: foreign ? "en" : "bg",
      weightKg: r() < 0.5 ? Math.round(55 + r() * 35) : null,
    })
    if (!res.ok) throw new Error(`${res.error} ${first}`)
    res.value.id = `cli-${translit(first)}-${translit(last)}`.replace(/[^a-z-]/g, "")
    clients.push(res.value)
    for (const s of ["surf", "sup", "windsurf"] as SportId[]) if (r() < 0.6 || s === "surf") res.value.levels[s] = level
  }
  maria.value.levels = { surf: "intermediate", sup: "beginner", sup_yoga: "beginner" }
  alex.value.levels = { surf: "beginner" }
  ema.value.levels = { swimming: "beginner" }
  clients[3]!.discount = { kind: "percent", value: 10, note: "Постоянен клиент" }
  clients[8]!.discount = { kind: "amount", value: 5, note: "Приятел на школата" }

  for (const c of db.clients) {
    if (c.id === "cli-lucas-moreau") continue // one client without a waiver, to demo the waiver step
    const a: Actor = { role: "client", id: c.parentId ?? c.id, name: c.firstName }
    signWaiver(db, a, c.id, c.lang)
  }

  // ---- Two weeks of lessons, rentals and café ---------------------------------------------------
  const lessonPlan: { base: BaseId; sport: SportId; type: "individual" | "group" }[] = [
    { base: "perla", sport: "surf", type: "group" },
    { base: "perla", sport: "surf", type: "individual" },
    { base: "perla", sport: "windsurf", type: "individual" },
    { base: "perla", sport: "windsurf", type: "group" },
    { base: "perla", sport: "sup", type: "group" },
    { base: "perla", sport: "sup_yoga", type: "group" },
    { base: "perla", sport: "yoga", type: "group" },
    { base: "perla", sport: "swimming", type: "individual" },
    { base: "silistar", sport: "surf", type: "group" },
    { base: "silistar", sport: "surf", type: "individual" },
    { base: "silistar", sport: "sup", type: "group" },
  ]
  const days: string[] = []
  for (let d = -7; d <= 7; d++) days.push(addDays(DEMO_TODAY, d))

  for (const day of days) {
    const past = day < DEMO_TODAY
    const isToday = day === DEMO_TODAY
    // bookings are made the evening before (future ones: yesterday evening)
    db.settings.demoNow = `${day < DEMO_TODAY ? addDays(day, -1) : addDays(DEMO_TODAY, -1)}T20:00`
    const count = isToday ? 22 : past ? 14 + Math.floor(r() * 6) : 6 + Math.floor(r() * 8)
    for (let k = 0; k < count; k++) {
      const plan = pick(lessonPlan)
      const client = pick(clients)
      const level: Level = plan.sport === "yoga" || plan.sport === "sup_yoga" || plan.sport === "swimming" ? "beginner" : (client.levels[plan.sport] ?? "beginner")
      const seats = plan.type === "individual" ? (r() < 0.25 ? 2 : 1) : r() < 0.3 ? 2 : 1
      const slots = findSlots(db, { baseId: plan.base, sportId: plan.sport, level, type: plan.type, seats, date: day, staff: true }).filter((s) => s.available)
      if (slots.length === 0) continue
      const slot = pick(slots)
      const online = r() < 0.7
      const product = r() < 0.12 ? "pack4" : "single"
      const res = createLessonBooking(db, online ? { role: "client", id: client.id, name: client.firstName } : RECEPTION[plan.base], {
        clientId: client.id,
        baseId: plan.base,
        sportId: plan.sport,
        level,
        type: plan.type,
        seats,
        date: day,
        start: slot.start,
        product,
        instructorId: online && r() < 0.15 ? slot.instructorId : null,
        pay: online ? "online" : isToday || r() < 0.3 ? "unpaid" : "cash",
        channel: pick(["card", "card", "apple_pay", "google_pay"] as const),
      })
      if (!res.ok) continue
    }

    // The demo family: Maria's surf lessons and the kids' lessons.
    if (day === DEMO_TODAY || day === addDays(DEMO_TODAY, 2) || day === addDays(DEMO_TODAY, -3)) {
      const mActor: Actor = { role: "client", id: DEMO_CLIENT_ID, name: "Мария" }
      const [slot] = findSlots(db, { baseId: "perla", sportId: "surf", level: "intermediate", type: "individual", seats: 1, date: day, start: day === DEMO_TODAY ? "11:00" : "10:00", staff: true })
      if (slot?.available) {
        createLessonBooking(db, day < DEMO_TODAY ? RECEPTION.perla : mActor, { clientId: DEMO_CLIENT_ID, baseId: "perla", sportId: "surf", level: "intermediate", type: "individual", seats: 1, date: day, start: slot.start, product: "single", instructorId: null, pay: day < DEMO_TODAY ? "cash" : "online", channel: "apple_pay" })
      }
    }

    // Rentals and café, per base.
    for (const base of ["perla", "silistar"] as BaseId[]) {
      db.settings.demoNow = `${day}T${isToday ? "09:25" : "09:10"}`
      if (past || isToday) {
        const n = isToday ? 2 : 3 + Math.floor(r() * 3)
        for (let k = 0; k < n; k++) {
          const sport = pick(base === "perla" ? (["sup", "kayak", "surf", "windsurf"] as SportId[]) : (["sup", "kayak", "surf"] as SportId[]))
          const client = pick(clients)
          const start = isToday ? "09:30" : fromMin(toMin("10:00") + Math.floor(r() * 7) * 60)
          const res = createRental(db, RECEPTION[base], {
            clientId: client.id,
            baseId: base,
            sportId: sport,
            level: client.levels[sport] ?? "beginner",
            qty: r() < 0.3 ? 2 : 1,
            date: day,
            start,
            mode: isToday ? (k === 0 ? "open" : "hours") : r() < 0.2 ? "day" : "hours",
            hours: isToday ? 1 : 1 + Math.floor(r() * 2),
            insurance: r() < 0.4,
            pay: isToday ? "unpaid" : r() < 0.5 ? "cash" : "unpaid",
          })
          if (res.ok && past) {
            db.settings.demoNow = `${day}T${fromMin(toMin(start) + (res.value.durationMin ?? 90))}`
            returnRental(db, RECEPTION[base], res.value.id)
            db.settings.demoNow = `${day}T09:10`
          }
        }
        // café: anonymous quick sales + sales onto tabs
        const sales = isToday ? 4 : 8 + Math.floor(r() * 10)
        for (let k = 0; k < sales; k++) {
          const onTab = r() < 0.45
          const items = [pick(db.menu), ...(r() < 0.5 ? [pick(db.menu)] : [])]
          sell(db, RECEPTION[base], {
            clientId: onTab ? pick(clients).id : null,
            baseId: base,
            lines: items.map((m) => ({ itemId: m.id, qty: r() < 0.2 ? 2 : 1 })),
            payNowCash: !onTab,
          })
        }
      }
    }

    // Close the past day: lessons done, a few no-shows, most tabs settled at the bar.
    if (past) {
      db.settings.demoNow = `${day}T19:30`
      for (const s of db.sessions.filter((x) => x.date === day && x.status === "scheduled")) {
        const bks = db.bookings.filter((b) => b.sessionId === s.id && b.status === "booked")
        for (const b of bks) if (r() < 0.04) markNoShow(db, RECEPTION[s.baseId], b.id)
        completeSession(db, RECEPTION[s.baseId], s.id)
      }
      for (const c of clients) {
        const due = db.tab.filter((e) => e.clientId === c.id && !e.paymentId && e.date === day)
        if (due.length > 0 && r() < 0.85) payBalance(db, RECEPTION[due[0]!.baseId], c.id, "cash", due[0]!.baseId)
      }
    }
  }

  // ---- Everything that is not a lesson -----------------------------------------------------------
  db.settings.demoNow = "2026-07-14T19:00"
  grantCredit(db, "cli-elena-dimitrova", 45, "Отмяна AK-1012 (лошо време)")
  grantCredit(db, DEMO_CLIENT_ID, 20, "Компенсация")

  // Camp tomorrow morning: first 2 hours, 6 beginner boards held.
  db.blocks.push({ id: "blk-camp", baseId: "perla", date: addDays(DEMO_TODAY, 1), start: "09:00", end: "11:00", kind: "camp", sports: [], equipment: [{ poolId: "perla-surf-beg", qty: 6 }], reason: "Детски лагер „Малки вълни“", createdBy: "st-manager" })
  // Weather block at Silistar in 3 days.
  db.blocks.push({ id: "blk-wind", baseId: "silistar", date: addDays(DEMO_TODAY, 3), start: "15:00", end: "19:00", kind: "block", sports: ["sup"], equipment: [], reason: "Прогноза за силен вятър — SUP спрян", createdBy: "st-rec-silistar" })

  db.events.push(
    { id: "ev-paddle", title: { bg: "Paddle Out на залез", en: "Sunset Paddle Out" }, description: { bg: "Общо излизане с дъски в памет на океана. Наемаш дъска или носиш своя.", en: "Community paddle out at sunset. Rent a board or bring your own." }, baseId: "perla", date: addDays(DEMO_TODAY, 3), start: "18:30", durationMin: 60, capacity: 30, price: 10, boardRentalPrice: 10, status: "open" },
    { id: "ev-cleanup", title: { bg: "Почистване на плажа + SUP", en: "Beach clean-up + SUP" }, description: { bg: "Сутрешно почистване, след това безплатен SUP час.", en: "Morning clean-up followed by a free SUP hour." }, baseId: "silistar", date: addDays(DEMO_TODAY, 5), start: "09:00", durationMin: 120, capacity: 20, price: 0, boardRentalPrice: 0, status: "open" },
  )
  for (const [i, c] of clients.slice(1, 13).entries()) {
    db.eventSignups.push({ id: `evs-${i}`, eventId: "ev-paddle", clientId: c.id, bringOwnBoard: i % 3 === 0, paid: i % 2 === 0 ? "online" : "onsite", createdAt: "2026-07-13T12:00:00" })
  }

  // Umbrellas today.
  db.settings.demoNow = `${DEMO_TODAY}T08:30`
  const umb: [number, string, string, "reserved" | "occupied", "online" | "phone"][] = [
    [1, "Мария Петрова", "09:30", "occupied", "online"],
    [2, "Георги Иванов", "10:00", "reserved", "phone"],
    [4, "Anna Schmidt", "11:00", "reserved", "online"],
    [7, "Елена Димитрова", "09:00", "occupied", "phone"],
    [11, "Николай Петков", "08:30", "reserved", "phone"],
    [12, "John Miller", "12:00", "reserved", "online"],
  ]
  for (const [n, name, at, status, source] of umb) {
    const c = db.clients.find((x) => `${x.firstName} ${x.lastName}` === name)
    db.umbrellaReservations.push({ id: `ur-${n}`, spotId: `sp-${n}`, date: DEMO_TODAY, clientId: c?.id ?? null, name, phone: c?.phone ?? "", arriveBy: at, extendedUntil: null, status, source, paid: false })
  }

  // Co-working today.
  for (const [i, c] of clients.slice(14, 19).entries()) {
    db.cowork.push({ id: `cw-${i}`, clientId: c.id, baseId: "perla", date: DEMO_TODAY, pass: i % 2 === 0 ? "day" : "pack", freeCoffeeTaken: i < 2 })
  }

  // MultiSport check-ins this morning (one is inside the 15-minute undo window).
  db.multisport.push(
    { id: "ms-1", clientId: clients[5]!.id, name: `${clients[5]!.firstName} ${clients[5]!.lastName}`, sportId: "sup", baseId: "perla", date: DEMO_TODAY, at: `${DEMO_TODAY}T09:05:00`, by: "st-rec-perla" },
    { id: "ms-2", clientId: null, name: "Милена Стоева", sportId: "surf", baseId: "perla", date: DEMO_TODAY, at: `${DEMO_TODAY}T09:22:00`, by: "st-rec-perla" },
  )

  // Expenses and daily cash closes for the past week.
  for (const day of days.filter((d) => d < DEMO_TODAY)) {
    db.expenses.push({ id: `exp-${day}-1`, date: day, baseId: "perla", category: pick(db.settings.expenseCategories), amount: Math.round(40 + r() * 160), note: "", by: "st-rec-perla" })
    if (r() < 0.5) db.expenses.push({ id: `exp-${day}-2`, date: day, baseId: "silistar", category: pick(db.settings.expenseCategories), amount: Math.round(20 + r() * 80), note: "", by: "st-rec-silistar" })
    for (const base of ["perla", "silistar"] as BaseId[]) {
      const expected = db.payments.filter((p) => p.date === day && p.baseId === base && p.method === "cash").reduce((s, p) => s + p.amount, 0)
      const diff = r() < 0.2 ? -Math.round(r() * 10) : 0
      db.cashCloses.push({ id: `cc-${day}-${base}`, baseId: base, date: day, expected: Math.round(expected * 100) / 100, counted: Math.round((expected + diff) * 100) / 100, difference: diff, note: diff ? "Липса — вероятно грешно ресто" : "", by: RECEPTION[base].id, at: `${day}T19:45:00` })
    }
  }
  void MANAGER

  // Release 2 (SchedulAI-inspired) data — after all bookings exist, on the demo clock.
  db.settings.demoNow = SETTINGS.demoNow
  seedRegistrations(db)
  seedStays(db)
  seedFollowUps(db)
  seedLessonReports(db)
  seedLedger(db)
  seedInstructors(db)
  seedInventory(db)

  db.notifications = db.notifications.slice(0, 120)
  db.settings.demoNow = SETTINGS.demoNow
  return db
}
