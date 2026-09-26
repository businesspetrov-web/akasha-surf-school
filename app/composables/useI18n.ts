// app/composables/useI18n.ts
// t() + locale-aware formatting. Everything reactive on session.lang.
import { computed } from "vue"
import type { L10n } from "@/types/domain"
import { pickL10n, translate } from "@/i18n"
import { useSession } from "@/stores/session"

export function useI18n() {
  const session = useSession()
  const lang = computed(() => session.lang)
  const locale = computed(() => (session.lang === "bg" ? "bg-BG" : "en-GB"))

  const t = (key: string, params?: Record<string, string | number>): string => translate(session.lang, key, params)
  const L = (v: L10n | null | undefined): string => pickL10n(session.lang, v)

  const eur = (n: number | null | undefined): string =>
    n === null || n === undefined || Number.isNaN(n)
      ? "—"
      : new Intl.NumberFormat(locale.value, { style: "currency", currency: "EUR", minimumFractionDigits: n % 1 === 0 ? 0 : 2 }).format(n)

  // "2026-07-15" → "ср, 15 юли"
  const day = (iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "long" }): string =>
    new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(locale.value, opts)

  const dateShort = (iso: string): string => {
    const d = iso.slice(0, 10)
    return `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
  }

  // "2026-07-15T09:30:00" → "15.07 09:30"
  const stampShort = (iso: string): string => `${iso.slice(8, 10)}.${iso.slice(5, 7)} ${iso.slice(11, 16)}`

  return { t, L, lang, locale, eur, day, dateShort, stampShort }
}
