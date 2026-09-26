// app/lib/time.ts
// Plain local-time helpers. The prototype reasons in "YYYY-MM-DD" dates and "HH:MM" times of the
// school's own day (Europe/Sofia); no timezone conversion happens anywhere in the domain layer.

export function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

export function fromMin(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number)
  const dt = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1))
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10))
  return Math.round((b - a) / 86400000)
}

// Minutes from `now` ("YYYY-MM-DDTHH:MM") until date + time. Negative when already past.
export function minutesUntil(now: string, date: string, time: string): number {
  const nowDate = now.slice(0, 10)
  const nowMin = toMin(now.slice(11, 16))
  return daysBetween(nowDate, date) * 1440 + toMin(time) - nowMin
}

export function nowDate(now: string): string {
  return now.slice(0, 10)
}

export function nowTime(now: string): string {
  return now.slice(11, 16)
}

export function ageOn(birthDate: string, onDate: string): number {
  let age = Number(onDate.slice(0, 4)) - Number(birthDate.slice(0, 4))
  if (onDate.slice(5) < birthDate.slice(5)) age -= 1
  return age
}

// Every date of the inclusive range.
export function dateRange(from: string, to: string): string[] {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

export function weekday(date: string): number {
  return new Date(`${date}T12:00:00`).getDay()
}
