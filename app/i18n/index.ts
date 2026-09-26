// app/i18n/index.ts
// BG is the main language, EN the option. Every area file under ./areas exports { bg, en };
// a missing EN string falls back to BG, a missing key renders as the key (easy to spot).
import type { L10n, Lang } from "@/types/domain"

type Dict = Record<string, string>
const modules = import.meta.glob<{ default: { bg: Dict; en: Dict } }>("./areas/*.ts", { eager: true })

export const DICT: Record<Lang, Dict> = { bg: {}, en: {} }
for (const m of Object.values(modules)) {
  Object.assign(DICT.bg, m.default.bg)
  Object.assign(DICT.en, m.default.en)
}

export function translate(lang: Lang, key: string, params?: Record<string, string | number>): string {
  let s = DICT[lang][key] ?? DICT.bg[key] ?? key
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v))
  return s
}

export function pickL10n(lang: Lang, v: L10n | null | undefined): string {
  if (!v) return ""
  return v[lang] || v.bg
}
