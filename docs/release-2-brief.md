# Release 2 — features inspired by SchedulAI

SchedulAI (schedulai.es) is a scheduling product for watersports schools. Its brochure lists ten capabilities
our prototype lacked. This release adds them, adapted to Akasha's rules from `docs/source/interview-summary.md`
(the interview rules win whenever the two disagree: e.g. online lessons are still paid in full upfront).

| # | Capability (SchedulAI) | Akasha adaptation | Owner |
| --- | --- | --- | --- |
| 1 | Shareable registration form with signature; review, approve or link to a profile | Public `/register` (BG/EN, children, stay dates, sports, drawn signature + waiver). Staff `/staff/registrations` review queue: approve → new client + season waiver + stay; link → existing profile; reject | A |
| 2 | Trip dates and lesson availability tracked separately; who is available and still needs a lesson | `Stay` (in town from–to, lessons wanted) and `LessonAvailability` (date, morning/afternoon/all). `/staff/stays`: who is in town on a day, who is available and still needs lessons, one-click "book" | A |
| 3 | Day, week and month views; instructor workloads; overlap check | Schedule gets Week and Month views + an instructor workload panel (hours/lessons per instructor per period, days off shown) | D |
| 4 | Follow-up tasks; open WhatsApp from the profile | `FollowUp` tasks (due date, assignee, done), `/staff/followups`, dashboard widget, WhatsApp / Viber / call buttons on the client profile | D |
| 5 | Instructor reports the outcome; admin confirms the final amount → charge (90 min €60 → 60 min €40) | `LessonReport`: instructor reports actual minutes, what was taught, topics, level suggestions. `/staff/lesson-reports` queue: admin confirms; when actual < booked the charge is prorated — unpaid lines are reduced, prepaid lessons get the difference back as credit (Akasha pays upfront) | B |
| 6 | Partial and advance payments, family balances, payment register CSV | Partial payment of a tab, advance payment (money on account), family view (parent + children), `/staff/payments` register with filters + CSV export | B |
| 7 | Instructor status, days off, commissions by instructor and lesson type, monthly totals | `/staff/instructors`: status, days off (block bookings — already enforced in `findSlots`), commission % per lesson type, monthly commission estimate, "save month" (`CommissionClose`) | C |
| 8 | Inventory by item and quantity; rentals with gear return separate from deposit refund | `/staff/inventory`: items by category/size/condition linked to bookable pools. Rental deposits (`Deposit`): take on rental, refund or retain separately from returning the gear; deposits held are not revenue | C |
| 9 | Reports: payments vs outstanding, totals by method, sessions by sport and level, students, hours per instructor, equipment, deposits held | New sections on `/staff/reports` | E |
| 10 | Settings: sports & levels, payment methods, language, time zone, instructor access | New tabs on `/staff/settings`; payment methods drive the payment buttons; instructor access toggles are enforced | E |

Docs (BRD addendum, competitor note) — F.

## Rules for every agent

- Read `docs/dev-brief.md` first and follow it. The new types are already in `app/types/domain.ts`
  (`Registration`, `Stay`, `LessonAvailability`, `FollowUp`, `LessonReport`, `Deposit`, `InventoryItem`,
  `CommissionClose`, `Instructor.daysOff/commission`, new `Settings` fields, `Source` "advance"), the Db
  collections exist (empty) in `app/data/seed.ts`, and the nav entries + i18n labels exist.
- Several agents work at the same time. Create/edit ONLY the files your task lists. Shared pages you must NOT
  edit: `app/pages/staff/clients/[id].vue`, `app/pages/staff/index.vue`, `app/types/domain.ts`,
  `app/data/seed.ts`, `app/data/catalog.ts`, `app/config/nav.ts`. If your feature belongs on the client
  profile or dashboard, build it as a self-contained component with a `clientId` (or no) prop and say in your
  final report exactly which line to add and where — the lead will mount it.
- Demo data for your collections: put a pure function `seed<Area>(db: Db): void` in your domain file that adds
  realistic records using the demo clock (Wed 15.07.2026) and existing client/instructor ids; report its name —
  the lead will call it from the seed. Your tests must not depend on the seed.
- New domain logic: pure functions in `app/lib/domain/<area>.ts` + `<area>.test.ts`, returning `Result`,
  permission checks via the `Actor`. Do not change the behaviour of existing domain functions except where your
  task says so.
- All strings BG + EN in your own `app/i18n/areas/<area>.ts`.
- Dev server: http://localhost:3000 (already running, do not start another). Run `npx vitest run` before you
  finish. Do not run `nuxt build/generate/prepare` or `npm install`.
