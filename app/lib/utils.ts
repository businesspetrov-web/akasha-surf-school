// app/lib/utils.ts
import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

// Merges class names and resolves conflicting Tailwind utility classes (e.g. "px-2 px-4" -> "px-4").
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

// The ONE rounding rule for money in this app. Two decimals, half AWAY FROM ZERO.
//
// Three things it has to do that a bare Math.round(n * 100) / 100 does not:
//   * survive binary drift. 1975 x 13.78 / 100 lands on 272.15499999999997, and a plain
//     Math.round silently loses that cent. The 1e-9 nudge is sized to beat the drift at real
//     money magnitudes - Number.EPSILON is not, because below its own ulp it adds nothing:
//     it fixes 1.005 but still returns 272.15 for the case above;
//   * round a negative the same distance as its mirror image, so a deduction and the credit
//     that cancels it are the same size (Math.round is half-toward-+Infinity, which would
//     make -1.005 round to -1.00 while 1.005 rounds to 1.01);
//   * normalise -0, so a zero amount compares equal to 0 everywhere (Object.is(-0, 0) is false).
export function round2(n: number): number {
  if (!Number.isFinite(n)) return 0
  const sign = n < 0 ? -1 : 1
  const rounded = (sign * Math.round(Math.abs(n) * 100 + 1e-9)) / 100
  // Normalise -0 so a zero amount compares equal to 0 everywhere.
  return rounded === 0 ? 0 : rounded
}

// Clamps `n` to the inclusive [min, max] range.
export function clamp(n: number, min: number, max: number): number {
  return Math.min(Math.max(n, min), max)
}

// Today's local calendar date as "YYYY-MM-DD".
export function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

// Extracts the {year, month (1-12), day} of an ISO date/date-time string using its
// leading "YYYY-MM-DD" characters, so a bare date-only input is never re-interpreted
// through a timezone.
function ymdOf(iso: string): { year: number; month: number; day: number } {
  const year = Number(iso.slice(0, 4))
  const month = Number(iso.slice(5, 7))
  const day = Number(iso.slice(8, 10))
  return { year, month, day }
}

// Adds `months` to `iso` as calendar months, clamping the day to the last day of the
// resulting month (e.g. 31 Jan + 1 month -> 28 Feb or 29 Feb in a leap year).
export function addMonthsCalendar(iso: string, months: number): string {
  const { year, month, day } = ymdOf(iso)
  const totalMonths = year * 12 + (month - 1) + months
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12
  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIndex + 1, 0).getDate()
  const clampedDay = Math.min(day, lastDayOfTargetMonth)
  return `${targetYear}-${pad2(targetMonthIndex + 1)}-${pad2(clampedDay)}`
}

// Whole calendar days between `a` and `b`, counted between their LOCAL midnights
// (so two timestamps on the same local calendar day are 0 days apart, not a raw
// millisecond-duration divide). Each side is first re-anchored to local midnight via
// `new Date(year, month, day)` from that date's own local components — never divided
// straight off the raw parsed timestamps — so a DST transition between `a` and `b`
// (a 23- or 25-hour local day) only ever perturbs the ms difference by up to an hour;
// Math.round absorbs that and always returns a whole day count.
export function daysBetween(a: string | Date, b: string | Date): number {
  const localMidnight = (value: string | Date): number => {
    const d = value instanceof Date ? value : new Date(value)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  return Math.round((localMidnight(b) - localMidnight(a)) / 86_400_000)
}

// The app's anchor for "now", resolved once when the module loads. Demo seed data is
// generated relative to this same anchor, so relative figures ("in 3 days", "30 days ago")
// stay stable within a session while real, user-entered dates are always measured against
// the actual calendar day.
export const NOW = new Date()

// Days until a future date (negative = overdue / expired).
export function daysUntil(target: string | Date, now: Date = NOW): number {
  return daysBetween(now, target)
}

// Whole days left before a deadline, measured on local-midnight boundaries (independent of the
// time of day). Negative = past; null = no deadline at all (empty or unparseable date). Accepts
// both a bare "YYYY-MM-DD" and a full ISO timestamp.
//
// The ONE deadline arithmetic (AUDM-26): Documents counts a document's expiry with it
// (`docDaysLeft`) and Maintenance counts a schedule's due date with it (`daysUntilReport`), so a
// date with exactly N days left can never read as N here and N-1 there. Platform's, because
// either module may be deselected while the other still counts.
export function wholeDaysLeft(deadline: string | null | undefined, now: Date = NOW): number | null {
  const raw = String(deadline ?? "").trim()
  if (!raw) return null
  const d = raw.includes("T") ? new Date(raw) : new Date(`${raw.slice(0, 10)}T00:00:00`)
  if (Number.isNaN(+d)) return null
  return daysBetween(now, d)
}

// Opens a data: URL file (PDF, image) in a new tab. Browsers block a top-level navigation
// straight to a data: URL, so the bytes go through a Blob URL instead; anything that is not
// a data: URL is opened as-is.
export function openDataFile(dataUrl: string | undefined | null): void {
  if (!dataUrl) return
  if (!dataUrl.startsWith("data:")) {
    window.open(dataUrl, "_blank", "noopener")
    return
  }
  try {
    const [head, body] = dataUrl.split(",", 2)
    const mime = /^data:([^;]+)/.exec(head ?? "")?.[1] ?? "application/octet-stream"
    const bin = atob(body ?? "")
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const url = URL.createObjectURL(new Blob([bytes], { type: mime }))
    window.open(url, "_blank", "noopener")
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch {
    window.open(dataUrl, "_blank", "noopener")
  }
}

// Up to two initials from a person's name ("Георги Марков" -> "ГМ").
export function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("")
}

// Trims, collapses internal whitespace runs to a single space, and lowercases —
// used to compare/dedupe person and company names regardless of casing/spacing.
export function normaliseName(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase()
}

// Turns an arbitrary label into a safe object/config key: lowercase, every run of
// characters outside [a-z], Cyrillic [а-я] and digits collapsed to one "_", prefixed
// with "x_" so the result is always a valid identifier even if the label starts with a digit.
export function slugKey(label: string): string {
  return `x_${label.toLowerCase().replace(/[^a-zа-я0-9]+/g, "_")}`
}
