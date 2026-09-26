# Developer brief — Akasha Surf School prototype

Read this before touching code. The source of the business rules is
`docs/source/interview-summary.md` (the client interview, in Bulgarian).

## Stack

Nuxt 4 SPA (`ssr: false`), Vue 3 `<script setup lang="ts">`, Tailwind v4, shadcn-vue components in
`app/components/ui/*` (copied from the ERP Factory template — use them, do not re-implement buttons,
dialogs, selects, tabs, tables, popovers, sheets…), Pinia, lucide-vue-next icons, vue-sonner toasts.
Deployed as a static site on GitHub Pages — **no server, no API**. All data lives in the browser.

## Data and rules — the one pattern

- `app/types/domain.ts` — the whole data model (`Db`). Read it first.
- `app/stores/db.ts` → `useDb().db` is the live, reactive, persisted database. **Read** it freely in
  computed()s.
- **Write only through domain functions** in `app/lib/domain/*.ts`, called via
  `useRun()` (`app/composables/useRun.ts`):
  ```ts
  const run = useRun()
  const b = run((db, actor) => cancelBooking(db, actor, id), "account.cancelled") // toast on error / success
  ```
  A domain function takes `(db, actor, …)`, enforces the rules and permissions, and returns
  `Result<T>` (`ok(value)` / `fail("i18n.key", params)`) — it never throws for a business rule.
- Existing domain modules (do not change their behaviour; add new functions in new files):
  `core.ts` (Actor, lookups), `availability.ts` (findSlots, equipment/instructor checks),
  `pricing.ts` (lessonQuote, rentalPrice), `bookings.ts` (create/move/cancel lessons, rentals,
  no-show, weather, transfer, confirm instructor), `tab.ts` (addTabEntry, balanceOf, payBalance,
  sell, discountTab, turnover), `credits.ts`, `clients.ts` (create/update, children, waivers,
  levels, notes, discount, GDPR, search), `notify.ts` (the outbox).
- A new area gets its own `app/lib/domain/<area>.ts` + `<area>.test.ts` (vitest, pure logic, see
  `domain.test.ts` for the style). Money: `money()` from core; ids: `uid()`; time: `app/lib/time.ts`.
  "Now" is always the demo clock `db.settings.demoNow` (`today(db)`, `nowHm(db)`, `stamp(db)`) —
  never `new Date()`.
- `useSession()` — `actor`, `role`, `isStaff`, `isClient`, `client`, `staffUser`, `instructorId`,
  `baseId` (the base the staff member is working at — filter staff pages by it), `lang`.

## i18n (BG main, EN option — both required)

- `useI18n()` → `t(key, params)`, `L(l10nObject)`, `eur(n)`, `day(iso)`, `dateShort`, `stampShort`.
- Every visible string is a key. Put your keys in your own file `app/i18n/areas/<area>.ts`
  exporting `{ bg: {...}, en: {...} }` (auto-merged; see `common.ts` for shared keys, statuses,
  levels, sources, errors). Never edit another area's file; `common.ts` only if a key is truly shared.

## UI rules

- Professional, calm, phone-first. Must work at 320px width. Staff pages: `definePageMeta({ layout: "staff" })`.
- Start pages with `<PageHeader :title :description>` (actions in `#actions` slot). Use `StatCard`,
  `EmptyState`, `InfoHint` (explanations hidden behind an info icon on hover), `StatusPill`
  (statuses), `AppIcon` (icon by name — add the icon to its map if missing), `ClientPicker`.
  Charts: `app/components/charts/*` (BarList, ColumnChart, DonutChart, TrendAreaChart, Sparkline, KpiTile).
- Brand colours (from the logo): `bg-brand-indigo`, `text-brand-teal`, `bg-brand-sun`; primary is teal.
- Never `alert()`/`confirm()` — use `Dialog`/`AlertDialog` and `toast`.
- Every form validates before calling the domain function (disable the submit while invalid);
  the domain function validates again.
- Every file starts with a one-line comment of its path, e.g. `<!-- app/pages/staff/pos.vue -->`.
- Double quotes, no semicolons, 2-space indent, English code/comments.

## Working together

Several agents work in this folder at the same time, each owning distinct files. Only create or
edit the files your task lists. **Do not** run `npm install`, `nuxt prepare`, `nuxt build`,
`npm run type-check` or start a dev server — one is already running at http://localhost:3000 with
hot reload. You may run `npx vitest run <your test file>`. You may open pages at localhost:3000 to
check them if you have browser tools.

Demo facts: the demo clock is Wed 15.07.2026 09:30. Demo personas: manager `st-manager`, reception
`st-rec-perla` / `st-rec-silistar`, instructors `st-ins-iva` / `st-ins-kaloyan`, clients `cli-maria`
(with children `cli-alex`, `cli-ema`), `cli-john-miller` (EN), `cli-lucas-moreau` (no waiver).
Log in at `/login`.
