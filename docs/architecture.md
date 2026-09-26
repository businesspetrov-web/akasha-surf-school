<!-- docs/architecture.md -->
# Akasha Surf School — Technical Architecture

| | |
|---|---|
| Version | 1.0 |
| Date | 26.09.2026 |
| Author | Pavel Petrov |
| Business source | `docs/BRD.md` (Bulgarian, v1.0) — rule ids such as `BR-BOOK-08` refer to it |
| Schema proposal | `supabase/schema.sql` (not applied anywhere) |
| Prototype | Nuxt 4 SPA, demo data in the browser, GitHub Pages |

This document describes the production design and how the working prototype maps onto it. The
prototype is the executable specification: its domain functions in `app/lib/domain/*.ts` encode the
business rules and their tests; production moves the same rules behind a database that enforces the
invariants the browser cannot (concurrency, permissions, scheduled jobs, real payments and e-mail).

---

## 1. System context

```mermaid
flowchart LR
  subgraph Users
    C[Client<br/>phone, BG/EN]
    R[Reception / Bar<br/>PC at Perla, phone at Silistar]
    I[Instructor<br/>phone]
    M[Manager<br/>PC + phone]
  end

  subgraph Akasha["Akasha system (Nuxt 4 on Vercel)"]
    SITE[Client site<br/>booking, payment, account]
    WS[Staff workspace<br/>schedule, POS, rentals, cash, reports]
    API[Nitro server routes<br/>payments, webhooks, jobs, exports]
  end

  subgraph Supabase["Supabase (EU region)"]
    DB[(Postgres<br/>RLS, RPC, exclusion constraints)]
    AUTH[Auth]
    ST[Storage<br/>camera snapshots, waiver PDFs]
    RT[Realtime]
    CRON[pg_cron]
  end

  BORIKA[BORIKA payment gateway<br/>card, Apple Pay, Google Pay, 3-D Secure]
  MAIL[E-mail provider<br/>Resend or similar]
  MS[MultiSport system<br/>external, no integration]
  INV[Invoicing software<br/>external, stays]
  CAM[Camera at Perla<br/>snapshot URL — if feasible]

  C --> SITE
  R --> WS
  I --> WS
  M --> WS
  SITE --> DB
  WS --> DB
  SITE --> API
  WS --> API
  API --> DB
  API <--> BORIKA
  API --> MAIL
  API --> CAM
  API --> ST
  DB --> RT --> WS
  CRON --> API
  R -. checks card in .-> MS
  M -. issues invoices in .-> INV
```

| External system | Integration | Notes |
|---|---|---|
| BORIKA | Redirect (hosted payment page) + signed server-to-server callback | Card data never touches our servers (BR-PAY-02). Refunds are done by the manager in the BORIKA merchant portal; we record them (BR-PAY-05). |
| E-mail provider | HTTPS API from a server route / job worker | Transactional only in phase 1; newsletter deferred (X-05). |
| MultiSport | None | Staff checks the card in MultiSport's own system; we store a check-in mark (BR-RENT-12…14). |
| Invoicing software | None | Phase 3 optional: Excel export of payments for the accountant. |
| Camera (Perla) | Server route fetches a JPEG snapshot at lesson start | Only if the camera exposes a snapshot URL (open item O-06). |

---

## 2. Recommended production stack

| Layer | Choice | Why |
|---|---|---|
| Web app | **Nuxt 4** (Vue 3.5, TypeScript), same codebase as the prototype | Components, pages, i18n and domain logic are reused as-is. |
| Hosting | **Vercel** (EU region functions) | Static assets on the CDN, Nitro server routes for payments, webhooks, exports. |
| Database | **Supabase Postgres** | Exclusion constraints and serializable RPCs give hard double-booking guarantees; RLS enforces the role matrix in the database. |
| Auth | **Supabase Auth** | E-mail magic link / password for clients, password + TOTP for staff (NFR-SEC-05). |
| Storage | **Supabase Storage** | Camera snapshots (private bucket, staff-only), signed waiver PDFs. |
| Realtime | **Supabase Realtime** | Schedule, POS and umbrella map update live on every device (NFR-PERF-07). |
| Jobs | **pg_cron** + a Vercel cron-triggered route | Reminders, expiries, umbrella hold release (§9). |
| E-mail | Resend (or Postmark / SES) | Simple API, EU sending, templates per language. |

### 2.1 Reuse of the ERP Factory "CoreERP" platform layer

The sibling project *ERP Factory* is a generic Nuxt 4 + Supabase template with a proven platform
layer. Akasha takes the platform, not the ERP modules:

| CoreERP piece | Used for |
|---|---|
| RBAC (roles, permission keys, fail-closed checks, route guard driven by one predicate) | The role × action matrix of BRD §2.2; `app/config/nav.ts` already follows the "hidden page = blocked page" rule. |
| Data adapters (`demo` in-memory + localStorage vs `api` Supabase), switched by `NUXT_PUBLIC_DATA_MODE` | The prototype's `useDb()` store becomes the `demo` adapter; production uses the `api` adapter. |
| UI kit (shadcn-vue components, DataTable, charts, PageHeader, StatCard, EmptyState) | Already copied into `app/components/ui/*`. |
| i18n layer | BG main + EN (the prototype already has `app/i18n/areas/*`). |
| Notifications pipeline (outbox table → worker → provider) | §9 of this document. |
| Audit log trigger pattern | NFR-AUD-01. |

---

## 3. From prototype to production

### 3.1 The prototype today

- `app/types/domain.ts` defines one in-memory `Db` object (every collection of §4).
- `app/stores/db.ts` holds it in Pinia, persisted to `localStorage`.
- Every write goes through a domain function `(db, actor, …) → Result<T>` in `app/lib/domain/*.ts`,
  which checks the role, the business rule and availability, mutates `db`, and appends to the
  notification outbox. It never throws for a business rule.
- "Now" is a demo clock (`settings.demoNow`), so scenarios are reproducible.
- Reminders, BORIKA and e-mail are simulated (outbox records only).

### 3.2 Mapping

| Prototype | Production |
|---|---|
| `Db` object in localStorage | Postgres tables (`supabase/schema.sql`), one per collection |
| `Actor { role, id }` passed to domain functions | `auth.uid()` + `staff_users.role` / `clients.auth_user_id`, read in RLS and RPCs |
| Domain function mutating `db` | **Read-only rules** (pricing, slot finding) stay in shared TypeScript for instant UI feedback; **writes** become Postgres RPCs (`book_lesson`, `move_booking`, `cancel_booking`, `create_rental`, `pay_tab`, …) that re-validate inside a transaction |
| `findSlots()` over arrays | Same TypeScript on the client for display + the `book_lesson` RPC as the authority; exclusion constraints as the last line of defence |
| `notify()` → `db.notifications` | Insert into `notifications` (outbox); a worker sends and stamps `sent_at` |
| `recordPayment(method: "online")` | Server route creates a `payment_intents` row, redirects to BORIKA; the signed callback inserts `payments` and settles `tab_entries` |
| `settings.demoNow` | `now()` in Europe/Sofia |
| Demo persona switcher at `/login` | Supabase Auth; staff invited by the manager |
| `canAccess(role, path)` in `nav.ts` | Same predicate for the UI + `app_can(role, action)` in SQL for RLS |

Migration effort is concentrated in the write path; pages and components change only where they
call `useRun()` (it will call an RPC instead of a local function).

---

## 4. Data model

All entities of `app/types/domain.ts`. `Settings` is a single-row table; `L10n` fields become
`*_bg` / `*_en` columns; embedded arrays (`participants`, `equipment`) become child tables.

```mermaid
erDiagram
  BASES ||--o{ EQUIPMENT_POOLS : has
  BASES ||--o{ SESSIONS : hosts
  BASES ||--o{ UMBRELLA_SPOTS : has
  SPORTS ||--o{ SPORT_BASES : "offered at"
  BASES ||--o{ SPORT_BASES : offers
  SPORTS ||--o{ SPORT_EQUIPMENT : needs
  SPORTS ||--o{ PRICE_ROWS : priced
  INSTRUCTORS ||--o{ INSTRUCTOR_BASES : "works at"
  INSTRUCTORS ||--o{ INSTRUCTOR_SPORTS : teaches
  INSTRUCTORS ||--o{ SESSIONS : leads
  STAFF_USERS }o--o| INSTRUCTORS : "is"
  CLIENTS ||--o{ CLIENTS : "parent of"
  CLIENTS ||--o{ CLIENT_LEVELS : has
  CLIENTS ||--o{ CLIENT_NOTES : has
  CLIENTS ||--o{ BOOKINGS : pays
  CLIENTS ||--o{ PACKAGES : owns
  CLIENTS ||--o{ CREDITS : owns
  CLIENTS ||--o{ WAIVERS : signs
  CLIENTS ||--o{ TAB_ENTRIES : owes
  CLIENTS ||--o{ PAYMENTS : makes
  SESSIONS ||--o{ BOOKINGS : groups
  BOOKINGS ||--o{ PARTICIPANTS : includes
  BOOKINGS ||--o{ BOOKING_EQUIPMENT : holds
  EQUIPMENT_POOLS ||--o{ BOOKING_EQUIPMENT : "drawn from"
  PACKAGES ||--o{ BOOKINGS : covers
  PAYMENTS ||--o{ TAB_ENTRIES : settles
  MENU_ITEMS ||--o{ TAB_ENTRIES : sold
  UMBRELLA_SPOTS ||--o{ UMBRELLA_RESERVATIONS : reserved
  CLIENTS ||--o{ UMBRELLA_RESERVATIONS : makes
  CLIENTS ||--o{ COWORK_VISITS : makes
  EVENTS ||--o{ EVENT_SIGNUPS : has
  CLIENTS ||--o{ EVENT_SIGNUPS : makes
  SLOT_BLOCKS ||--o{ BLOCK_EQUIPMENT : holds
  EQUIPMENT_POOLS ||--o{ BLOCK_EQUIPMENT : "drawn from"
  CLIENTS ||--o{ MULTISPORT_CHECKINS : "checked in"
  BASES ||--o{ CASH_CLOSES : closes
  BASES ||--o{ EXPENSES : incurs
  NOTIFICATIONS }o--o| CLIENTS : "sent to"
  RENTAL_PRICES }o--|| EQUIPMENT_POOLS : "priced by kind+tier"

  BASES {
    text id PK "perla|silistar"
    text name_bg
    time open_time
    time close_time
    bool has_camera
    bool weak_internet
  }
  SPORTS {
    text id PK
    int duration_min
    bool is_lesson
    bool is_rental
    bool group_only
    int group_max
    bool tiered
    bool multisport
    numeric flat_price
  }
  EQUIPMENT_POOLS {
    text id PK
    text base_id FK
    equip_kind kind
    tier tier
    int qty
  }
  INSTRUCTORS {
    uuid id PK
    text name
    text phone
    text color
    bool active
  }
  STAFF_USERS {
    uuid id PK
    uuid auth_user_id
    app_role role
    text base_id FK
    uuid instructor_id FK
  }
  CLIENTS {
    uuid id PK
    uuid auth_user_id
    uuid parent_id FK
    text email
    date birth_date
    lang lang
    int no_shows
    jsonb discount
    bool deleted
  }
  SESSIONS {
    uuid id PK
    text base_id FK
    text sport_id FK
    level level
    lesson_type type
    tstzrange during
    uuid instructor_id FK
    session_status status
    bool rebook_unlocked
  }
  BOOKINGS {
    uuid id PK
    text code
    booking_kind kind
    uuid session_id FK
    uuid client_id FK
    int seats
    tstzrange during
    numeric price
    paid_by paid_by
    uuid package_id FK
    booking_status status
  }
  PACKAGES {
    uuid id PK
    uuid client_id FK
    text sport_id FK
    lesson_type type
    int hours
    int used_hours
    date valid_until
    numeric price
  }
  CREDITS {
    uuid id PK
    uuid client_id FK
    numeric amount
    numeric used
    date expires_on
  }
  WAIVERS {
    uuid id PK
    uuid client_id FK
    int season
    waiver_kind kind
    uuid signed_by
    timestamptz signed_at
  }
  TAB_ENTRIES {
    uuid id PK
    uuid client_id FK
    text base_id FK
    tab_source source
    numeric amount
    uuid payment_id FK
  }
  PAYMENTS {
    uuid id PK
    uuid client_id FK
    text base_id FK
    numeric amount
    pay_method method
    pay_channel channel
    bool refunded
  }
  EVENTS {
    uuid id PK
    text base_id FK
    tstzrange during
    int capacity
    numeric price
    numeric board_rental_price
  }
  SLOT_BLOCKS {
    uuid id PK
    text base_id FK
    tstzrange during
    block_kind kind
    text reason
  }
```

Supporting tables not in the prototype: `payment_intents` (BORIKA round-trip), `audit_log`,
`outbox_jobs` (scheduled notifications), `app_permissions` (role × action).

**Time representation.** The prototype stores `date` + `"HH:MM"` + `durationMin`. Production stores
a `tstzrange during` on sessions, bookings, blocks and events (computed from the same inputs in
Europe/Sofia), because range operators (`&&`) and GiST indexes make overlap checks exact and fast.
An open rental's range is `[start, closing)` until it is returned, then `[start, returned_at)` —
exactly what `bookingSpan()` does today.

---

## 5. Availability algorithm

Source: `app/lib/domain/availability.ts` (`findSlots`). Business rules BR-BOOK-06…10, 26, 27;
BR-RENT-05…07; BR-EVT-01…03.

```text
findSlots(base, sport, level, type, seats, date, [start], [instructor], [excludeBooking]):
  starts = every full hour from opening while start + duration <= closing
  equipment = for each kind the sport needs: the pool at this base for (kind, tier(level))
  for each start:
    reject if sport not at base / no pool / in the past (clients only)
    reject if a "block" covers [start, end) for this sport (or all sports)
    reject if individual and seats > 2
    if group: find an open group session (same base, sport, level, start, [instructor])
       -> join it if groupMax - seatsTaken >= seats AND equipment is free
    candidates = active instructors at base teaching sport, [= chosen], not busy in [start, end)
       (moving a booking that is alone in its session frees that session's instructor time)
    reject if no candidate                      -- instructor is the LEADING constraint
    reject if any pool: qty - used(start, end) < seats
       used = Σ qty of booked/completed/no_show bookings overlapping + Σ camp holds overlapping
    pick = chosen instructor, else the candidate with the fewest sessions that day (tie: name)
```

Key properties:

1. **Two constraints, one answer.** A slot is available only when an instructor *and* the
   equipment are free (D-14). Equipment is counted, not assigned (D-15): pools are `(base, kind,
   tier)`; windsurf uses a board pool (tiered) and the shared sail pool.
2. **Group joining.** A group request joins an existing session of the same base/sport/level/start
   before opening a new one, so groups fill up instead of fragmenting instructors.
3. **Auto-pick.** Fewest lessons that day, ties alphabetical (D-13, A-27). A chosen instructor adds
   the fee and needs reception confirmation (BR-BOOK-11).
4. **Blocks and camps.** `kind = block` removes the slot (for all or listed sports); `kind = camp`
   holds equipment counts from the pools for its window (BR-EVT-03).
5. **Open rentals** occupy their equipment until returned or until closing, so an unreturned board
   is never double-rented.
6. **No-shows keep occupying** equipment for their slot (the board was reserved), cancelled ones do not.

In production the same function runs on the client for display; the booking RPC re-runs the checks
inside a transaction and the database constraints (§10) make a lost race impossible.

---

## 6. Booking state machine

```mermaid
stateDiagram-v2
  [*] --> PendingPayment: client starts online booking
  PendingPayment --> Booked: BORIKA callback OK
  PendingPayment --> [*]: payment failed / 15 min timeout (slot released)
  [*] --> Booked: staff booking (cash / on tab / package)
  Booked --> Booked: move (client >=24h or unlocked; staff any time)
  Booked --> Booked: instructor transfer / sport change (weather)
  Booked --> Cancelled: cancel >=24h -> credit = paid
  Booked --> Cancelled: cancel <24h by manager -> credit 0..paid
  Booked --> Cancelled: weather cancel -> full credit / package hour back
  Booked --> Completed: session done / rental returned
  Booked --> NoShow: marked by staff -> hour lost, no_shows + 1
  Completed --> [*]
  Cancelled --> [*]
  NoShow --> [*]
```

`PendingPayment` does not exist in the prototype (payment is simulated synchronously); production
needs it because BORIKA is a redirect flow. A pending booking holds its seats and equipment for at
most 15 minutes (`hold_expires_at`), after which a job cancels it.

Session states: `scheduled → done | cancelled`. A session is cancelled automatically when its last
active booking leaves it (`releaseSession`).

Instructor-choice sub-state: `instructor_confirmed = false` until reception confirms (BR-BOOK-11).

---

## 7. Payment flows

| Flow | Steps | Result in the ledger |
|---|---|---|
| **Online lesson/rental (BORIKA)** | 1. RPC `book_lesson` creates booking (`pending_payment`) + tab entries + `payment_intents`. 2. Server route signs the BORIKA request (order id = intent id, amount, currency EUR, merchant URL). 3. Client pays on the BORIKA page (3-D Secure; Apple/Google Pay). 4. BORIKA calls back; the route verifies the signature (MAC/P_SIGN), amount and order id, idempotently. 5. On success: `payments` row (`online`, channel), tab entries settled, booking → `booked`, e-mail N-01. On failure: booking cancelled, hold released. | Tab lines paid by one online payment |
| **Cash at the bar** | Staff books or sells; `pay_tab(client, 'cash')` settles the whole remaining balance. No e-mail (BR-PAY-03). | One cash payment covering all unpaid lines |
| **Tab settlement online** | Client opens account → "Pay" → same BORIKA flow for the full due amount → N-16. | One online payment |
| **Credits** | On cancellation a `credits` row (expires 30.09). At booking the client can apply credit; a negative tab line "credit used" is added and the remainder is paid. Credit use is a `payments.method = credit` row, excluded from takings. | Internal means of payment, not revenue on the day of use |
| **Packages** | First booking buys the package (price = pack price × seats), creates `packages` with `used_hours = 1`. Later bookings consume one hour, no payment. The instructor-choice fee on a package lesson goes on the tab (A-12). | Revenue recognised at purchase |
| **Discounts** | Profile discount: applied inside the quote. Tab discount: negative tab line by staff. Both visible to the client. | Net amounts |
| **Refund** | Manager refunds in BORIKA / hands cash, then marks the payment `refunded` in the system with a note. | Payment excluded from takings (BR-PAY-05) |
| **Day close** | Per base: expected cash = Σ cash payments of the day at the base (A-33) → counted → difference → mandatory note if ≠ 0 → `cash_closes` row; the day becomes read-only for reception (BR-PAY-08, 10). | Audit record; N-27 to manager if difference |

Rollover (BR-TAB-08) needs no job: unpaid tab lines simply stay unpaid; "old debt" = unpaid lines
dated before today.

---

## 8. Permissions

The single source is a role × action table (`app_permissions`) with a SQL helper
`app_can(role, action)` used by RLS policies and RPCs, and the same keys used by the UI
(`nav.ts` `canAccess`). Condensed from BRD §2.2:

| Action key | manager | reception | instructor | client |
|---|---|---|---|---|
| `schedule.view_all` | ✔ | ✔ | ✔ | — |
| `booking.create_for_client` | ✔ | ✔ | — | own/children, online pay only |
| `booking.move` | ✔ | ✔ | own sessions | own, ≥24h or unlocked |
| `booking.cancel` | ✔ (any time, discretionary credit) | ≥24h or unlocked | — | own, ≥24h or unlocked |
| `booking.confirm_instructor` | ✔ | ✔ | — | — |
| `session.transfer` | ✔ | ✔ | own sessions | — |
| `session.complete`, `booking.no_show` | ✔ | ✔ | ✔ | — |
| `session.weather` | ✔ | ✔ | — | — |
| `block.manage` | ✔ | ✔ | — | — |
| `client.view_full` (incl. notes) | ✔ | ✔ | ✔ | — |
| `client.edit` | ✔ | ✔ | — | own/children |
| `client.level`, `client.note` | ✔ | ✔ | ✔ | — |
| `client.discount` | ✔ | ✔ | — | — |
| `client.gdpr_delete` | ✔ (also with debt) | no debt only | — | self, no debt |
| `rental.onsite`, `rental.return`, `multisport.checkin` | ✔ | ✔ | — | — |
| `pos.sell`, `tab.cash` | ✔ | ✔ | — | — |
| `tab.pay_online` | — | — | — | own/children |
| `cash.day_view`, `cash.close` | ✔ all bases | own base | — | — |
| `finance.history`, `payment.refund`, `reports.view`, `expense.view` | ✔ | — | — | — |
| `expense.create` | ✔ | ✔ | — | — |
| `event.manage`, `umbrella.manage`, `cowork.manage` | ✔ | ✔ | — | — |
| `settings.manage` (booking open/close, fees, limits, menu, prices, inventory, instructors) | ✔ | — | — | — |

Row scoping on top of actions: reception sees money only for **its base and today** (BR-PAY-09);
instructors never read `payments`, `cash_closes`, `expenses` (they see a per-booking paid/unpaid flag
through a view); clients read only rows where `client_id` is themselves or one of their children.

---

## 9. Notifications pipeline and scheduled jobs

```mermaid
flowchart LR
  RPC[RPC / server route] -- insert --> OUT[(notifications outbox)]
  CRON[pg_cron every 5 min] -- enqueue due reminders --> OUT
  OUT --> W[Worker route<br/>claims unsent rows FOR UPDATE SKIP LOCKED]
  W --> MAIL[E-mail provider]
  W --> APP[In-app feed via Realtime]
  W -- sent_at / error / attempts --> OUT
```

- Every notification of BRD §6 is a row: `channel`, `audience`, recipient, template key, params,
  `lang` (from the client profile), `send_after`, `sent_at`, `attempts`, `error`.
- The worker renders the BG or EN template, sends, and retries with back-off (max 5 attempts).
- Idempotency: a unique key `(template, ref_id, recipient, send_after)` prevents duplicate reminders.

| Job | Schedule | Action | BRD |
|---|---|---|---|
| Lesson reminder 24h | every 5 min | bookings starting in (24h, 24h + 5 min] → N-04 | D-24 |
| Lesson reminder 2h | every 5 min | bookings starting in (2h, 2h + 5 min] → N-05 | D-24 |
| Package expiry | daily 09:00 | packages with `valid_until = today + 2` and hours left → N-06 | D-24 |
| Rental ending | every minute (09:00–19:00) | fixed rentals ending in 5 min / ended → N-17 | D-27 |
| Umbrella hold expiry | every 5 min | reservations `reserved` past `coalesce(extended_until, arrive_by + 60 min)` → `released` + N-18 | D-37 |
| Pending payment timeout | every minute | `pending_payment` older than 15 min → cancel, release hold | §6 |
| Credit expiry reminder | 23.09 09:00 | clients with unused credit → N-26 | P-09 |
| Credit burn | 01.10 00:05 | credits with `expires_on < today` are closed (balance 0, reason "expired") | D-19 |
| Open rentals at closing | daily at closing time | open rentals not returned → alert reception | §4.2 edge |
| Camera snapshot | at each session start (Perla) | fetch snapshot → Storage → link to session | D-34 |
| Waiver retention | monthly | purge waivers older than 5 years | D-25 |
| BORIKA reconciliation | daily 02:00 | compare `payments` with BORIKA settlement report | §4.7 edge |

---

## 10. Concurrency — no double booking in production

The prototype is single-user; production has many devices writing at once. Three layers:

1. **Exclusion constraint per instructor.**
   `EXCLUDE USING gist (instructor_id WITH =, during WITH &&) WHERE (status <> 'cancelled')` on
   `sessions` (needs `btree_gist`). Two overlapping live sessions for the same instructor cannot
   exist, whatever the application does (AC-GEN-02).
2. **Serializable booking RPC for equipment.** Equipment is a *count*, which an exclusion
   constraint cannot express. `book_lesson` / `create_rental` / `move_booking` run as
   `SECURITY DEFINER` functions that `SELECT … FOR UPDATE` the affected `equipment_pools` rows
   (a stable lock order: pool id ascending), recompute the used quantity for the range, and insert.
   Concurrent bookings touching the same pool serialise on the row lock; different pools proceed in
   parallel. Group seat counts lock the `sessions` row the same way.
3. **Idempotent payments.** The BORIKA callback is keyed by the intent id; replays do nothing. If a
   payment succeeds for a hold that already expired and the slot is gone, the route auto-refunds
   (or flags it for the manager) and notifies.

The UI keeps showing optimistic availability from the shared TypeScript `findSlots`; the RPC's
answer is authoritative and a lost race returns the same i18n error keys as the prototype
(`avail.noEquipment`, `avail.instructorBusy`).

---

## 11. Weak internet at Silistar — offline strategy

| Measure | Detail |
|---|---|
| PWA | Service worker caches the app shell, fonts, icons and the master data (sports, pools, menu, prices). Installable on the reception phone. |
| Small payloads | Staff pages load only their base and today; lists are paginated; images are lazy. Target < 500 KB first load. |
| Optimistic UI | POS sales, MultiSport marks, rental returns and co-working visits are applied locally at once. |
| Outbound queue | Those actions are stored in IndexedDB with a client-generated UUID and replayed in order when online. The server treats the UUID as an idempotency key. A badge shows "N waiting". |
| Not offline | Anything that consumes a scarce resource (lesson, rental start, umbrella, event seat) requires a live round-trip — the button is disabled offline with an explanation (NFR-PERF-06). |
| Realtime fallback | If the websocket drops, the schedule polls every 30 s. |
| Conflict policy | Queued POS/tab writes are append-only lines, so they never conflict; a replayed MultiSport mark that violates "one per day" is dropped and reported. |

---

## 12. GDPR

- **Data minimisation:** the profile holds exactly BR-CLI-01 fields; weight, emergency contact and
  photo are optional.
- **Deletion (`gdpr_delete_client` RPC):** if the client (and children) owe nothing → anonymise
  immediately; if they owe → only the manager may, and N-21 is sent. Anonymisation blanks name,
  e-mail, phone, emergency contact, weight, photo and notes and sets `deleted = true`; the auth user
  is deleted. Bookings, tab entries and payments keep the anonymous `client_id` for accounting.
- **Waivers:** kept 5 years from signing even after deletion, then purged by a job. They reference
  the anonymised client; the signer's name is stored on the waiver itself.
- **Camera snapshots:** private bucket, staff-only, purged at season end.
- **Location:** Supabase EU region; the e-mail provider with an EU data-processing agreement.
- **Access requests:** a client can download his data (profile, bookings, tab) as JSON/PDF — phase 2.

---

## 13. Security

- RLS **on every table**; the anon key can read only public catalogue views (sports, bases, prices,
  open events, umbrella availability without names).
- All writes that touch money or availability go through `SECURITY DEFINER` RPCs with
  `set search_path = public` and explicit `app_can()` checks; direct `insert/update` on those tables
  is not granted to `authenticated`.
- BORIKA keys and the e-mail API key live only in Vercel server env; callback signatures verified.
- Staff: invitation only, TOTP for the manager, 12 h idle session timeout.
- Audit trigger on bookings, sessions, tab entries, payments, credits, packages, clients (discount,
  levels), waivers and settings → `audit_log` (append-only, manager-readable).
- Rate limiting on public endpoints (booking, sign-up) at the Vercel edge.

---

## 14. Testing strategy

| Level | What | Tooling |
|---|---|---|
| Domain unit tests | Every rule in `app/lib/domain/*` (already started: `domain.test.ts`) — pricing, slots, packages, credits, cancellation windows, tab balance. These stay the specification. | Vitest |
| Database tests | Exclusion constraint rejects overlap; RPC equipment locking; RLS per role (a reception user cannot read other bases' payments; an instructor cannot read `payments`). | pgTAP or Vitest against a local Supabase |
| Concurrency test | 50 parallel `book_lesson` calls for the last 2 boards → exactly 2 succeed. | Script against local Supabase |
| Payment tests | BORIKA test terminal: success, decline, timeout, duplicate callback, late callback after hold expiry. | BORIKA test environment |
| E2E | The BRD acceptance scenarios (AC-BOOK-15 end-to-end, AC-PAY-03 day close, AC-UMB-02 hold expiry) in BG and EN at 320 px and desktop. | Playwright |
| Offline | Silistar profile: throttled 3G + offline toggles; queued POS sales replay once. | Playwright network emulation |
| UAT | Two-week pilot with reception before the season (BRD §8.3). | Manual checklist |

---

## 15. Phased delivery plan

Effort is rough, in developer-weeks (one experienced full-stack developer with AI assistance),
starting from the prototype.

| Phase | Scope | Effort | Target |
|---|---|---|---|
| **0. Confirmation** | Collect real data (price list, inventory, instructors, menu, umbrella plan), confirm the BRD §9 assumptions, BORIKA contract and test terminal. | 1 week (mostly the school) | Nov 2026 |
| **1. MVP** | Supabase schema + RLS + RPCs; auth for staff and clients; lesson booking with slots, groups, packages, instructor choice; schedule (staff + instructor phone view); waivers; the single tab + café POS; BORIKA online payment + cash; credits, cancellations, no-show, weather actions, transfers; day takings + cash close; transactional e-mail + 24h/2h reminders + package expiry; audit log; PWA shell. | 8–10 weeks | ready for pilot May 2027 |
| **2. Operations** | Rentals (fixed/open, insurance, expiry alerts) + MultiSport marks; umbrellas with plan and hold expiry; co-working with seat limit and free coffee; events (Paddle Out) and camps/blocks with affected-booking list; offline queue for Silistar. | 5–6 weeks | season start June 2027 |
| **3. Management** | Reports with Excel/PDF export, expenses by category; camera snapshot (if feasible); accounting export / invoicing link; corporate clients; newsletter consent; data export for GDPR requests. | 4–6 weeks | during/after season 2027 |

Risks: BORIKA onboarding lead time (start in phase 0); real price list complexity (per-person vs
per-group pricing, A-04); Silistar connectivity (validate the PWA on site in May).
