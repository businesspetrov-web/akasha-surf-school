// app/lib/domain/reports.test.ts
// Report aggregations must add up: totals equal the sum of their parts and match the daily turnover.
import { describe, expect, it } from "vitest"
import { buildSeed } from "@/data/seed"
import { money } from "./core"
import { turnover } from "./tab"
import { buildReport, presetRange, revenueByBase, revenueByDay, revenueBySource, topSports, type ReportFilter } from "./reports"

const db = buildSeed()
const ALL: ReportFilter = { from: "2026-07-01", to: "2026-07-31", baseId: null }
const sum = (xs: number[]): number => money(xs.reduce((s, x) => s + x, 0))

describe("reports", () => {
  it("presets: week Mon–Sun, month 1st–last, season", () => {
    expect(presetRange("week", "2026-07-15", "2026-06-01", "2026-09-30")).toEqual({ from: "2026-07-13", to: "2026-07-19" })
    expect(presetRange("week", "2026-07-19", "2026-06-01", "2026-09-30")).toEqual({ from: "2026-07-13", to: "2026-07-19" })
    expect(presetRange("month", "2026-07-15", "2026-06-01", "2026-09-30")).toEqual({ from: "2026-07-01", to: "2026-07-31" })
    expect(presetRange("month", "2026-09-03", "2026-06-01", "2026-09-30")).toEqual({ from: "2026-09-01", to: "2026-09-30" })
    expect(presetRange("season", "2026-07-15", "2026-06-01", "2026-09-30")).toEqual({ from: "2026-06-01", to: "2026-09-30" })
  })

  it("revenue by day matches the daily turnover", () => {
    for (const d of revenueByDay(db, { ...ALL, baseId: "perla" })) {
      const t = turnover(db, "perla", d.date)
      expect(d.total).toBe(t.total)
      expect(d.cash).toBe(t.cash)
    }
  })

  it("totals equal the sum of the parts (days, sources, bases)", () => {
    const r = buildReport(db, ALL)
    expect(r.revenue).toBeGreaterThan(0)
    expect(r.revenue).toBe(sum(r.byDay.map((d) => d.total)))
    expect(r.revenue).toBe(sum(r.bySource.map((s) => s.amount)))
    expect(r.revenue).toBe(sum(r.byBase.map((b) => b.amount)))
    expect(r.revenue).toBe(money(r.cash + r.online))
    expect(r.net).toBe(money(r.revenue - r.expenses))
    expect(r.expenses).toBe(sum(r.expenseCats.map((c) => c.amount)))
    const perla = revenueByDay(db, { ...ALL, baseId: "perla" })
    const sil = revenueByDay(db, { ...ALL, baseId: "silistar" })
    expect(r.revenue).toBe(money(sum(perla.map((d) => d.total)) + sum(sil.map((d) => d.total))))
    expect(sum(revenueBySource(db, { ...ALL, baseId: "perla" }).map((s) => s.amount))).toBe(revenueByBase(db, ALL)[0]!.amount)
  })

  it("sports, heatmap and instructor load are consistent", () => {
    const r = buildReport(db, ALL)
    expect(r.sports[0]!.people).toBeGreaterThanOrEqual(r.sports.at(-1)!.people)
    expect(topSports(db, ALL).length).toBeGreaterThan(0)
    expect(r.heat.rows).toHaveLength(7)
    expect(r.heat.total).toBe(sum(r.heat.rows.flatMap((x) => x.cells)))
    expect(r.heat.max).toBeGreaterThan(0)
    const lessons = db.sessions.filter((s) => s.status !== "cancelled" && s.date >= ALL.from && s.date <= ALL.to).length
    expect(sum(r.instructors.map((i) => i.lessons))).toBe(lessons)
    for (const i of r.instructors) expect(i.noShows).toBeLessThanOrEqual(i.participants)
  })

  it("an empty or inverted period gives zeros, not errors", () => {
    const r = buildReport(db, { from: "2026-07-20", to: "2026-07-10", baseId: null })
    expect(r.revenue).toBe(0)
    expect(r.byDay).toHaveLength(0)
  })
})
