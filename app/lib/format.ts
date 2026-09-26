// app/lib/format.ts
// Bulgarian-locale display formatting for dates, timestamps, money and numbers.
// All timestamp display (formatDate/formatDateTime) is anchored to Europe/Sofia so the
// UI reads consistently regardless of the device's own clock/timezone; a bare "YYYY-MM-DD"
// date-only string is treated as a calendar date and never re-projected through a timezone.

const EMPTY = "—"
const SOFIA_TZ = "Europe/Sofia"
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

function partsOf(date: Date, options: Intl.DateTimeFormatOptions): Record<string, string> {
  const parts = new Intl.DateTimeFormat("bg-BG", { ...options, timeZone: SOFIA_TZ }).formatToParts(date)
  const out: Record<string, string> = {}
  for (const part of parts) out[part.type] = part.value
  return out
}

// dd.MM.yyyy — empty/invalid input renders as an em dash.
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return EMPTY
  const dateOnly = DATE_ONLY.exec(iso)
  if (dateOnly) {
    const [, y, m, d] = dateOnly
    return `${d}.${m}.${y}`
  }
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return EMPTY
  const p = partsOf(parsed, { day: "2-digit", month: "2-digit", year: "numeric" })
  return `${p.day}.${p.month}.${p.year}`
}

// dd.MM.yyyy HH:mm in Europe/Sofia local time — empty/invalid input renders as an em dash.
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return EMPTY
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return EMPTY
  const p = partsOf(parsed, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
  return `${p.day}.${p.month}.${p.year} ${p.hour}:${p.minute}`
}

// Currency amount, bg-BG grouping/decimal conventions — null/NaN renders as an em dash.
// Whether a 4-digit amount (e.g. 1234.56) gets a thousands separator is ICU/CLDR-version
// dependent (this Node's bg-BG data only groups from 5 digits up); this function is a thin,
// un-opinionated Intl wrapper and its tests assert real Intl.NumberFormat output rather than
// a hand-picked expectation, so it stays correct across Node/ICU versions.
export function formatMoney(n: number | null | undefined, currency = "BGN"): string {
  if (n === null || n === undefined || Number.isNaN(n)) return EMPTY
  return new Intl.NumberFormat("bg-BG", { style: "currency", currency }).format(n)
}

// Plain number, bg-BG decimal comma, at most 2 fraction digits — null/NaN renders as an em dash.
export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return EMPTY
  return new Intl.NumberFormat("bg-BG", { maximumFractionDigits: 2 }).format(n)
}

// Fuzzy Bulgarian relative time ("току-що" / "преди 5 минути" / "след 2 часа"),
// falling back to formatDate once the gap is 7 days or more.
export function relativeTime(iso: string, now: Date | string = new Date()): string {
  const then = new Date(iso)
  const current = typeof now === "string" ? new Date(now) : now
  if (Number.isNaN(then.getTime()) || Number.isNaN(current.getTime())) return EMPTY

  const diffSec = Math.round((current.getTime() - then.getTime()) / 1000)
  const future = diffSec < 0
  const abs = Math.abs(diffSec)
  const unit = (value: number, one: string, many: string): string => `${value} ${value === 1 ? one : many}`

  if (abs < 60) return "току-що"

  let phrase: string
  if (abs < 3600) phrase = unit(Math.round(abs / 60), "минута", "минути")
  else if (abs < 86400) phrase = unit(Math.round(abs / 3600), "час", "часа")
  else if (abs < 604800) phrase = unit(Math.round(abs / 86400), "ден", "дни")
  else return formatDate(iso)

  return future ? `след ${phrase}` : `преди ${phrase}`
}

// "Bulgarian month year" of a "YYYY-MM" period, e.g. "септември 2026" — the caller capitalises
// it for display.
//
// It lives here rather than next to the month grid it was written for because four modules now
// label a period with it: Schedule's calendar, Payroll's run tile, Finance's spend trend and the
// utilisation card. A module must not import another module's lib for a date format, and three
// copies of one Intl call is the other way to lose (rule 28). app/lib/schedule/month-grid.ts
// re-exports it so its own callers were not touched.
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number)
  return new Date(y ?? 0, (m ?? 1) - 1, 1).toLocaleDateString("bg-BG", { month: "long", year: "numeric" })
}
