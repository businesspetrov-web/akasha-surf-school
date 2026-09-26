-- supabase/schema.sql
-- =====================================================================================
-- Akasha Surf School — production database schema PROPOSAL (PostgreSQL 15+ / Supabase)
--
-- STATUS: PROPOSAL ONLY. This file is NOT applied to any database. It documents the target
-- design described in docs/architecture.md and mirrors the prototype model in
-- app/types/domain.ts. Business rule ids (BR-BOOK-08, …) refer to docs/BRD.md.
--
-- Author: Pavel Petrov · Version 1.0 · 26.09.2026
--
-- Design notes
--  * Time: sessions, bookings, blocks and events store a tstzrange `during` (Europe/Sofia input),
--    so overlaps are exact (&&) and indexable (GiST).
--  * Double booking: an exclusion constraint forbids overlapping live sessions per instructor;
--    equipment counts are protected by row locks in the booking RPCs (see lock_pool_and_check).
--  * Permissions: one role × action table (app_permissions) + app_can(role, action), used by RLS
--    policies and RPCs; the UI uses the same action keys.
--  * Money: numeric(10,2), euro only.
--  * Writes that touch availability or money go through SECURITY DEFINER RPCs; direct
--    insert/update on those tables is not granted to `authenticated`.
-- =====================================================================================

create extension if not exists btree_gist;
create extension if not exists pgcrypto;
-- create extension if not exists pg_cron;   -- scheduled jobs (reminders, expiries), see architecture §9

-- -------------------------------------------------------------------------------------
-- 1. Enums
-- -------------------------------------------------------------------------------------
create type app_role        as enum ('manager', 'reception', 'instructor', 'client');
create type lang_code       as enum ('bg', 'en');
create type skill_level     as enum ('beginner', 'intermediate', 'advanced');
create type lesson_type     as enum ('individual', 'group');
create type product_kind    as enum ('single', 'pack4', 'pack7', 'custom');
create type equip_kind      as enum ('surf_board', 'windsurf_board', 'windsurf_sail', 'sup_board', 'kayak');
create type equip_tier      as enum ('beginner', 'advanced');          -- null = untiered pool
create type session_status  as enum ('scheduled', 'done', 'cancelled');
create type booking_kind    as enum ('lesson', 'rental');
create type booking_status  as enum ('pending_payment', 'booked', 'completed', 'cancelled', 'no_show');
create type booking_source  as enum ('online', 'reception', 'phone');
create type paid_by         as enum ('online', 'package', 'credit', 'cash', 'multisport', 'unpaid');
create type pay_method      as enum ('cash', 'online', 'credit');
create type pay_channel     as enum ('card', 'apple_pay', 'google_pay');
create type tab_source      as enum ('lesson', 'rental', 'cafe', 'coworking', 'umbrella', 'event', 'insurance', 'other');
create type menu_category   as enum ('coffee', 'soft', 'food', 'bar');
create type spot_kind       as enum ('set', 'shade');
create type umbrella_status as enum ('reserved', 'occupied', 'released', 'cancelled');
create type cowork_pass     as enum ('day', 'pack');
create type event_status    as enum ('open', 'closed', 'cancelled');
create type event_payment   as enum ('online', 'onsite');
create type block_kind      as enum ('block', 'camp');
create type waiver_kind     as enum ('adult', 'child');
create type discount_kind   as enum ('percent', 'amount');
create type notif_channel   as enum ('email', 'sms', 'app');
create type notif_audience  as enum ('client', 'reception', 'manager', 'instructor');
create type intent_status   as enum ('created', 'redirected', 'paid', 'failed', 'expired', 'refunded');

-- -------------------------------------------------------------------------------------
-- 2. Settings (single row) and master data
-- -------------------------------------------------------------------------------------
create table settings (
  id                      boolean primary key default true check (id),   -- exactly one row
  season                  int not null,
  season_start            date not null,
  season_end              date not null,
  online_booking_open     boolean not null default false,               -- BR-BOOK-01, manager toggle
  booking_window_days     int not null default 14 check (booking_window_days between 1 and 122),
  instructor_choice_fee   numeric(10,2) not null default 10 check (instructor_choice_fee >= 0),
  rental_insurance_fee    numeric(10,2) not null default 6  check (rental_insurance_fee >= 0),
  cowork_seats            int not null default 8 check (cowork_seats >= 0),
  cowork_day_price        numeric(10,2) not null default 12 check (cowork_day_price >= 0),
  cowork_pack_price       numeric(10,2) not null default 50 check (cowork_pack_price >= 0),
  cancel_hours            int not null default 24 check (cancel_hours >= 0),
  umbrella_hold_minutes   int not null default 60 check (umbrella_hold_minutes >= 0),
  multisport_undo_minutes int not null default 15 check (multisport_undo_minutes >= 0),
  show_transfer_to_client boolean not null default true,
  payment_hold_minutes    int not null default 15 check (payment_hold_minutes > 0),
  check (season_end > season_start)
);

create table bases (
  id            text primary key check (id ~ '^[a-z_]+$'),              -- 'perla', 'silistar'
  name_bg       text not null,
  name_en       text not null,
  beach_bg      text not null default '',
  beach_en      text not null default '',
  open_time     time not null default '09:00',
  close_time    time not null default '19:00',
  has_camera    boolean not null default false,
  camera_url    text,
  weak_internet boolean not null default false,
  check (close_time > open_time)
);

create table sports (
  id            text primary key check (id ~ '^[a-z_]+$'),              -- 'surf', 'sup_yoga', …
  name_bg       text not null,
  name_en       text not null,
  icon          text not null default 'Waves',
  duration_min  int not null check (duration_min > 0),                  -- BR-BOOK-04
  is_lesson     boolean not null,
  is_rental     boolean not null,
  group_only    boolean not null default false,
  group_max     int not null check (group_max >= 1),                    -- BR-BOOK-07
  tiered        boolean not null default false,                         -- board pool split by level
  multisport    boolean not null default false,                         -- BR-RENT-14
  kids_friendly boolean not null default true,
  flat_price    numeric(10,2) check (flat_price is null or flat_price >= 0), -- diving €120
  active        boolean not null default true,
  check (is_lesson or is_rental)
);

create table sport_bases (
  sport_id text not null references sports(id) on delete cascade,
  base_id  text not null references bases(id) on delete cascade,
  primary key (sport_id, base_id)
);

-- What one participant takes (windsurf = board + sail).
create table sport_equipment (
  sport_id text not null references sports(id) on delete cascade,
  kind     equip_kind not null,
  primary key (sport_id, kind)
);

create table equipment_pools (
  id      text primary key,                                              -- 'perla-surf-beg'
  base_id text not null references bases(id),
  kind    equip_kind not null,
  tier    equip_tier,                                                    -- null = shared pool
  qty     int not null check (qty >= 0),
  unique nulls not distinct (base_id, kind, tier),
  check (kind in ('surf_board', 'windsurf_board') or tier is null)       -- only boards are tiered
);

create table price_rows (
  sport_id text not null references sports(id) on delete cascade,
  level    skill_level not null,
  type     lesson_type not null,
  single   numeric(10,2) not null check (single >= 0),                   -- per person per session
  pack4    numeric(10,2) not null check (pack4 >= 0),                    -- 4 h within 5 days
  pack7    numeric(10,2) not null check (pack7 >= 0),                    -- 7 h within 10 days
  primary key (sport_id, level, type)
);

create table rental_prices (
  kind      equip_kind not null,
  tier      equip_tier,
  price_hour numeric(10,2) not null check (price_hour >= 0),
  price_day  numeric(10,2) not null check (price_day >= 0),
  unique nulls not distinct (kind, tier)
);

create table menu_items (
  id       uuid primary key default gen_random_uuid(),
  category menu_category not null,                                       -- 4 categories, BR-TAB-05
  name_bg  text not null,
  name_en  text not null,
  price    numeric(10,2) not null check (price >= 0),
  active   boolean not null default true
);

create table umbrella_spots (
  id      uuid primary key default gen_random_uuid(),
  base_id text not null references bases(id),
  number  int not null check (number > 0),
  kind    spot_kind not null,
  price   numeric(10,2) not null check (price >= 0),                     -- €15 set / €20 shade
  row_no  int not null check (row_no > 0),
  col_no  int not null check (col_no > 0),
  active  boolean not null default true,
  unique (base_id, number),
  unique (base_id, row_no, col_no)
);

create table expense_categories (
  id     uuid primary key default gen_random_uuid(),
  name   text not null unique,
  active boolean not null default true
);

-- -------------------------------------------------------------------------------------
-- 3. People
-- -------------------------------------------------------------------------------------
create table instructors (
  id     uuid primary key default gen_random_uuid(),
  name   text not null,
  phone  text not null default '',
  color  text not null default '#2bb3b1' check (color ~ '^#[0-9a-fA-F]{6}$'),
  active boolean not null default true
);

create table instructor_bases (
  instructor_id uuid not null references instructors(id) on delete cascade,
  base_id       text not null references bases(id) on delete cascade,
  primary key (instructor_id, base_id)
);

create table instructor_sports (
  instructor_id uuid not null references instructors(id) on delete cascade,
  sport_id      text not null references sports(id) on delete cascade,
  primary key (instructor_id, sport_id)
);

create table staff_users (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  uuid unique references auth.users(id) on delete set null,
  name          text not null,
  role          app_role not null check (role <> 'client'),
  base_id       text references bases(id),                               -- null = all bases (manager)
  instructor_id uuid unique references instructors(id),
  email         text not null unique,
  active        boolean not null default true,
  check (role <> 'instructor' or instructor_id is not null),
  check (role <> 'reception' or base_id is not null)
);

create table clients (
  id                uuid primary key default gen_random_uuid(),
  auth_user_id      uuid unique references auth.users(id) on delete set null,
  parent_id         uuid references clients(id),                         -- child sub-profile
  first_name        text not null,
  last_name         text not null,
  email             text not null default '',
  phone             text not null default '',
  birth_date        date,                                                -- null only after GDPR anonymisation
  weight_kg         numeric(5,1) check (weight_kg is null or (weight_kg > 0 and weight_kg < 250)),
  emergency_contact text not null default '',
  photo_path        text,
  lang              lang_code not null default 'bg',
  no_shows          int not null default 0 check (no_shows >= 0),        -- BR-BOOK-22
  discount_kind     discount_kind,                                       -- BR-CLI-08
  discount_value    numeric(10,2),
  discount_note     text not null default '',
  created_at        timestamptz not null default now(),
  deleted           boolean not null default false,                      -- GDPR anonymised
  deleted_at        timestamptz,
  check (parent_id is null or parent_id <> id),
  check (deleted or birth_date is not null),
  check (deleted or parent_id is not null or (email <> '' and phone <> '')), -- BR-CLI-01 (adults)
  check ((discount_kind is null) = (discount_value is null)),
  check (discount_kind is distinct from 'percent' or discount_value between 0 and 100),
  check (discount_value is null or discount_value > 0)
);
create unique index clients_adult_email_uq on clients (lower(email)) where parent_id is null and not deleted; -- BR-CLI-02
create index clients_parent_idx on clients (parent_id);
create index clients_phone_idx on clients (regexp_replace(phone, '\D', '', 'g'));

create table client_levels (
  client_id uuid not null references clients(id) on delete cascade,
  sport_id  text not null references sports(id),
  level     skill_level not null,
  set_by    uuid references staff_users(id),
  set_at    timestamptz not null default now(),
  primary key (client_id, sport_id)
);

create table client_notes (                                              -- staff only, BR-CLI-06
  id        uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  author_id uuid not null references staff_users(id),
  text      text not null check (length(trim(text)) > 0),
  at        timestamptz not null default now()
);
create index client_notes_client_idx on client_notes (client_id, at desc);

create table waivers (                                                   -- BR-WVR-*, kept 5 years
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references clients(id) on delete restrict,
  season       int not null,
  kind         waiver_kind not null,
  signed_by    uuid not null references clients(id) on delete restrict,  -- the adult or the parent
  signer_name  text not null,                                            -- survives anonymisation
  signed_at    timestamptz not null default now(),
  lang         lang_code not null,
  text_version text not null,
  recorded_by  uuid references staff_users(id),                          -- signed on site (P-07)
  unique (client_id, season),
  check (kind = 'adult' or signed_by <> client_id)
);

-- -------------------------------------------------------------------------------------
-- 4. Schedule, bookings, packages, credits
-- -------------------------------------------------------------------------------------
create table sessions (
  id                   uuid primary key default gen_random_uuid(),
  base_id              text not null references bases(id),
  sport_id             text not null references sports(id),
  level                skill_level not null,
  type                 lesson_type not null,
  during               tstzrange not null check (not isempty(during) and lower_inc(during) and not upper_inc(during)),
  instructor_id        uuid not null references instructors(id),       -- BR-BOOK-27: never without
  status               session_status not null default 'scheduled',
  note                 text not null default '',
  rebook_unlocked      boolean not null default false,                  -- BR-BOOK-23 (c)
  camera_snapshot_path text,                                            -- BR-BOOK-31
  created_at           timestamptz not null default now(),
  -- BR-BOOK-26 / AC-GEN-02: an instructor can never have two overlapping live sessions.
  constraint sessions_no_instructor_overlap
    exclude using gist (instructor_id with =, during with &&) where (status <> 'cancelled')
);
create index sessions_base_day_idx on sessions (base_id, lower(during));
create index sessions_during_gist on sessions using gist (base_id, during);

create table packages (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references clients(id),
  sport_id     text not null references sports(id),
  level        skill_level not null,
  type         lesson_type not null,
  product      product_kind not null check (product <> 'single'),
  hours        int not null check (hours > 0),
  used_hours   int not null default 0,
  purchased_on date not null default current_date,
  valid_until  date not null,                                             -- first lesson day + 4 / + 9
  price        numeric(10,2) not null check (price >= 0),
  check (used_hours between 0 and hours),
  check (product <> 'pack4' or hours = 4),
  check (product <> 'pack7' or hours = 7),
  check (product <> 'custom' or hours > 7)
);
create index packages_client_idx on packages (client_id, valid_until);

create table bookings (
  id                   uuid primary key default gen_random_uuid(),
  code                 text not null unique check (code ~ '^AK-[0-9]+$'),
  kind                 booking_kind not null,
  base_id              text not null references bases(id),
  sport_id             text not null references sports(id),
  level                skill_level not null,
  session_id           uuid references sessions(id),
  client_id            uuid not null references clients(id),           -- payer / organiser
  seats                int not null check (seats >= 1),
  during               tstzrange not null check (not isempty(during)),  -- open rental: [start, closing)
  open_rental          boolean not null default false,
  price                numeric(10,2) not null default 0 check (price >= 0),
  paid_by              paid_by not null default 'unpaid',
  package_id           uuid references packages(id),
  instructor_chosen    boolean not null default false,
  instructor_confirmed boolean not null default true,
  insurance            boolean not null default false,
  status               booking_status not null default 'booked',
  source               booking_source not null,
  hold_expires_at      timestamptz,                                     -- pending_payment only
  created_at           timestamptz not null default now(),
  created_by           uuid,                                            -- staff_users.id or clients.id
  cancelled_at         timestamptz,
  returned_at          timestamptz,
  check ((kind = 'lesson') = (session_id is not null)),
  check (kind = 'rental' or not open_rental),
  check (kind = 'rental' or not insurance),
  check (status <> 'pending_payment' or hold_expires_at is not null),
  check (status <> 'cancelled' or cancelled_at is not null),
  check (paid_by <> 'package' or package_id is not null),
  check (instructor_chosen or instructor_confirmed)
);
create index bookings_session_idx on bookings (session_id);
create index bookings_client_idx on bookings (client_id, lower(during) desc);
create index bookings_base_day_idx on bookings (base_id, lower(during));
create index bookings_during_gist on bookings using gist (base_id, during) where (status in ('pending_payment', 'booked', 'completed', 'no_show'));
create index bookings_pending_idx on bookings (hold_expires_at) where status = 'pending_payment';

create table booking_participants (
  id         uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings(id) on delete cascade,
  client_id  uuid references clients(id),
  name       text not null,
  email      text not null default '',
  invited    boolean not null default false,
  registered boolean not null default false,
  check (registered = (client_id is not null))
);
create index booking_participants_booking_idx on booking_participants (booking_id);

create table booking_equipment (                                         -- counts drawn from pools
  booking_id uuid not null references bookings(id) on delete cascade,
  pool_id    text not null references equipment_pools(id),
  qty        int not null check (qty > 0),
  primary key (booking_id, pool_id)
);
create index booking_equipment_pool_idx on booking_equipment (pool_id);

create table credits (                                                   -- BR-BOOK-19/21
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid not null references clients(id),
  amount     numeric(10,2) not null check (amount > 0),
  used       numeric(10,2) not null default 0,
  reason     text not null,
  booking_id uuid references bookings(id),
  created_at timestamptz not null default now(),
  expires_on date not null,                                               -- always the season end
  check (used >= 0 and used <= amount)
);
create index credits_client_idx on credits (client_id, expires_on);

-- -------------------------------------------------------------------------------------
-- 5. Money: tab, payments, BORIKA intents, cash close, expenses
-- -------------------------------------------------------------------------------------
create table payments (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid references clients(id),                              -- null = anonymous quick sale
  base_id     text not null references bases(id),
  day         date not null default current_date,
  at          timestamptz not null default now(),
  amount      numeric(10,2) not null check (amount >= 0),
  method      pay_method not null,
  channel     pay_channel,
  by_user     uuid,                                                     -- staff id, or client id online
  refunded    boolean not null default false,                           -- BR-PAY-05, marked by manager
  refunded_at timestamptz,
  note        text not null default '',
  intent_id   uuid unique,                                              -- BORIKA order, idempotency
  check ((method = 'online') = (channel is not null)),
  check (method <> 'online' or intent_id is not null),
  check (not refunded or refunded_at is not null)
);
create index payments_base_day_idx on payments (base_id, day);
create index payments_client_idx on payments (client_id, at desc);

create table tab_entries (                                               -- one running tab per client
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid references clients(id),                              -- null = anonymous sale
  base_id     text not null references bases(id),
  day         date not null default current_date,
  at          timestamptz not null default now(),
  source      tab_source not null,
  description text not null,
  amount      numeric(10,2) not null,                                    -- negative = discount / credit used
  ref_id      uuid,                                                      -- booking, menu item, reservation …
  payment_id  uuid references payments(id),
  created_by  uuid,
  check (client_id is not null or payment_id is not null)               -- anonymous sale is paid at once
);
create index tab_entries_client_unpaid_idx on tab_entries (client_id, day) where payment_id is null;
create index tab_entries_base_day_idx on tab_entries (base_id, day);
create index tab_entries_ref_idx on tab_entries (ref_id);

create table payment_intents (                                           -- BORIKA round trip
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references clients(id),
  base_id      text not null references bases(id),
  amount       numeric(10,2) not null check (amount > 0),
  currency     char(3) not null default 'EUR' check (currency = 'EUR'),
  entry_ids    uuid[] not null,                                          -- tab lines it will settle
  booking_id   uuid references bookings(id),
  status       intent_status not null default 'created',
  borika_rrn   text,                                                     -- retrieval reference number
  borika_code  text,                                                     -- response code
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);
alter table payments add constraint payments_intent_fk foreign key (intent_id) references payment_intents(id);

create table cash_closes (                                               -- BR-PAY-08
  id         uuid primary key default gen_random_uuid(),
  base_id    text not null references bases(id),
  day        date not null,
  expected   numeric(10,2) not null,
  counted    numeric(10,2) not null check (counted >= 0),
  difference numeric(10,2) generated always as (counted - expected) stored,
  note       text not null default '',
  by_user    uuid not null references staff_users(id),
  at         timestamptz not null default now(),
  unique (base_id, day),
  check (counted = expected or length(trim(note)) > 0)                   -- note required on difference
);

create table expenses (
  id          uuid primary key default gen_random_uuid(),
  day         date not null,
  base_id     text not null references bases(id),
  category_id uuid not null references expense_categories(id),
  amount      numeric(10,2) not null check (amount > 0),
  note        text not null default '',
  by_user     uuid not null references staff_users(id),
  created_at  timestamptz not null default now()
);
create index expenses_day_idx on expenses (day, base_id);

-- -------------------------------------------------------------------------------------
-- 6. Umbrellas, co-working, events, blocks, MultiSport
-- -------------------------------------------------------------------------------------
create table umbrella_reservations (
  id             uuid primary key default gen_random_uuid(),
  spot_id        uuid not null references umbrella_spots(id),
  day            date not null,
  client_id      uuid references clients(id),
  name           text not null,
  phone          text not null default '',
  arrive_by      time not null,
  extended_until time,                                                   -- manual extension by reception
  status         umbrella_status not null default 'reserved',
  source         booking_source not null,
  paid           boolean not null default false,
  created_at     timestamptz not null default now(),
  check (extended_until is null or extended_until > arrive_by)
);
-- One live reservation per spot and day (BR-UMB-04).
create unique index umbrella_one_live_per_spot on umbrella_reservations (spot_id, day) where status in ('reserved', 'occupied');

create table cowork_visits (
  id                uuid primary key default gen_random_uuid(),
  client_id         uuid not null references clients(id),
  base_id           text not null references bases(id),
  day               date not null,
  pass              cowork_pass not null,
  free_coffee_taken boolean not null default false,                      -- BR-COW-04
  created_at        timestamptz not null default now(),
  unique (client_id, day)
);
create index cowork_visits_day_idx on cowork_visits (base_id, day);     -- seat limit check in RPC

create table events (
  id                 uuid primary key default gen_random_uuid(),
  title_bg           text not null,
  title_en           text not null,
  description_bg     text not null default '',
  description_en     text not null default '',
  base_id            text not null references bases(id),
  during             tstzrange not null check (not isempty(during)),
  capacity           int not null check (capacity > 0),
  price              numeric(10,2) not null check (price >= 0),
  board_rental_price numeric(10,2) not null default 0 check (board_rental_price >= 0),
  signup_deadline    timestamptz not null,                               -- default: end of previous day
  status             event_status not null default 'open',
  created_by         uuid references staff_users(id),
  check (signup_deadline <= lower(during))
);

create table event_signups (
  id              uuid primary key default gen_random_uuid(),
  event_id        uuid not null references events(id) on delete cascade,
  client_id       uuid not null references clients(id),
  bring_own_board boolean not null,
  paid            event_payment not null,
  created_at      timestamptz not null default now(),
  unique (event_id, client_id)
);

create table slot_blocks (                                               -- BR-EVT-01..03
  id         uuid primary key default gen_random_uuid(),
  base_id    text not null references bases(id),
  during     tstzrange not null check (not isempty(during)),
  kind       block_kind not null,
  reason     text not null check (length(trim(reason)) > 0),
  created_by uuid not null references staff_users(id),
  created_at timestamptz not null default now()
);
create index slot_blocks_gist on slot_blocks using gist (base_id, during);

create table block_sports (                                              -- empty = all sports
  block_id uuid not null references slot_blocks(id) on delete cascade,
  sport_id text not null references sports(id),
  primary key (block_id, sport_id)
);

create table block_equipment (                                           -- camps hold equipment
  block_id uuid not null references slot_blocks(id) on delete cascade,
  pool_id  text not null references equipment_pools(id),
  qty      int not null check (qty > 0),
  primary key (block_id, pool_id)
);

create table multisport_checkins (                                       -- a mark only, BR-RENT-12..15
  id         uuid primary key default gen_random_uuid(),
  client_id  uuid references clients(id),
  name       text not null,
  sport_id   text not null references sports(id),                      -- must be a multisport sport (RPC)
  base_id    text not null references bases(id),
  day        date not null default current_date,
  at         timestamptz not null default now(),
  by_user    uuid not null references staff_users(id),
  booking_id uuid references bookings(id)                               -- the €0 rental holding equipment
);
create unique index multisport_once_per_day on multisport_checkins (client_id, day) where client_id is not null;

-- -------------------------------------------------------------------------------------
-- 7. Notifications outbox and audit log
-- -------------------------------------------------------------------------------------
create table notifications (
  id         uuid primary key default gen_random_uuid(),
  at         timestamptz not null default now(),
  channel    notif_channel not null,
  audience   notif_audience not null,
  to_client  uuid references clients(id),
  to_staff   uuid references staff_users(id),
  to_base    text references bases(id),                                 -- e.g. "reception of Perla"
  to_address text,                                                      -- e-mail of an invitee
  template   text not null,                                             -- i18n key, e.g. email.bookingConfirmed
  params     jsonb not null default '{}'::jsonb,
  lang       lang_code not null default 'bg',
  ref_id     uuid,
  send_after timestamptz not null default now(),
  sent_at    timestamptz,
  attempts   int not null default 0,
  error      text,
  check (num_nonnulls(to_client, to_staff, to_base, to_address) >= 1)
);
create unique index notifications_idem on notifications (template, ref_id, coalesce(to_client, to_staff), send_after) where ref_id is not null;
create index notifications_due_idx on notifications (send_after) where sent_at is null;

create table audit_log (                                                 -- NFR-AUD-01, append-only
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid,
  actor_role app_role,
  table_name text not null,
  row_id     text not null,
  action     text not null check (action in ('insert', 'update', 'delete')),
  old_data   jsonb,
  new_data   jsonb
);
create index audit_log_row_idx on audit_log (table_name, row_id, at desc);

-- -------------------------------------------------------------------------------------
-- 8. Permissions: role × action and helpers
-- -------------------------------------------------------------------------------------
create table app_permissions (
  role   app_role not null,
  action text not null,
  primary key (role, action)
);

insert into app_permissions (role, action) values
  -- manager: everything
  ('manager', 'schedule.view_all'), ('manager', 'booking.create_for_client'), ('manager', 'booking.move'),
  ('manager', 'booking.cancel'), ('manager', 'booking.cancel_late'), ('manager', 'booking.confirm_instructor'),
  ('manager', 'session.transfer'), ('manager', 'session.complete'), ('manager', 'session.weather'),
  ('manager', 'block.manage'), ('manager', 'client.view_full'), ('manager', 'client.edit'),
  ('manager', 'client.level'), ('manager', 'client.note'), ('manager', 'client.discount'),
  ('manager', 'client.gdpr_delete'), ('manager', 'client.gdpr_delete_with_debt'),
  ('manager', 'rental.onsite'), ('manager', 'rental.return'), ('manager', 'multisport.checkin'),
  ('manager', 'pos.sell'), ('manager', 'tab.cash'), ('manager', 'tab.discount'),
  ('manager', 'cash.day_view'), ('manager', 'cash.close'), ('manager', 'finance.history'),
  ('manager', 'payment.refund'), ('manager', 'reports.view'), ('manager', 'expense.create'),
  ('manager', 'expense.view'), ('manager', 'event.manage'), ('manager', 'umbrella.manage'),
  ('manager', 'cowork.manage'), ('manager', 'settings.manage'), ('manager', 'audit.view'),
  -- reception / bar
  ('reception', 'schedule.view_all'), ('reception', 'booking.create_for_client'), ('reception', 'booking.move'),
  ('reception', 'booking.cancel'), ('reception', 'booking.confirm_instructor'), ('reception', 'session.transfer'),
  ('reception', 'session.complete'), ('reception', 'session.weather'), ('reception', 'block.manage'),
  ('reception', 'client.view_full'), ('reception', 'client.edit'), ('reception', 'client.level'),
  ('reception', 'client.note'), ('reception', 'client.discount'), ('reception', 'client.gdpr_delete'),
  ('reception', 'rental.onsite'), ('reception', 'rental.return'), ('reception', 'multisport.checkin'),
  ('reception', 'pos.sell'), ('reception', 'tab.cash'), ('reception', 'tab.discount'),
  ('reception', 'cash.day_view'), ('reception', 'cash.close'), ('reception', 'expense.create'),
  ('reception', 'event.manage'), ('reception', 'umbrella.manage'), ('reception', 'cowork.manage'),
  -- instructor
  ('instructor', 'schedule.view_all'), ('instructor', 'booking.move_own'), ('instructor', 'session.transfer_own'),
  ('instructor', 'session.complete'), ('instructor', 'client.view_full'), ('instructor', 'client.level'),
  ('instructor', 'client.note'),
  -- client (always scoped to self and children)
  ('client', 'booking.create_own'), ('client', 'booking.move_own'), ('client', 'booking.cancel_own'),
  ('client', 'client.edit_own'), ('client', 'tab.pay_online'), ('client', 'umbrella.reserve'),
  ('client', 'event.signup'), ('client', 'waiver.sign'), ('client', 'client.gdpr_delete_own');

-- The caller's role: staff role if the auth user is staff, 'client' if a client, else null.
create or replace function current_app_role() returns app_role
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select s.role from staff_users s where s.auth_user_id = auth.uid() and s.active),
    (select 'client'::app_role from clients c where c.auth_user_id = auth.uid() and not c.deleted)
  )
$$;

create or replace function current_staff_id() returns uuid
language sql stable security definer set search_path = public as $$
  select s.id from staff_users s where s.auth_user_id = auth.uid() and s.active
$$;

create or replace function current_staff_base() returns text
language sql stable security definer set search_path = public as $$
  select s.base_id from staff_users s where s.auth_user_id = auth.uid() and s.active
$$;

create or replace function current_instructor_id() returns uuid
language sql stable security definer set search_path = public as $$
  select s.instructor_id from staff_users s where s.auth_user_id = auth.uid() and s.active
$$;

create or replace function current_client_id() returns uuid
language sql stable security definer set search_path = public as $$
  select c.id from clients c where c.auth_user_id = auth.uid() and not c.deleted
$$;

-- The one permission predicate (mirrors canAccess() in app/config/nav.ts).
create or replace function app_can(p_role app_role, p_action text) returns boolean
language sql stable security definer set search_path = public as $$
  select p_role is not null and exists (select 1 from app_permissions where role = p_role and action = p_action)
$$;

-- True if the client row is the caller or one of the caller's children (BR-CLI-03).
create or replace function is_my_client(p_client uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from clients c
    where c.id = p_client and not c.deleted
      and (c.auth_user_id = auth.uid() or c.parent_id = current_client_id())
  )
$$;

-- -------------------------------------------------------------------------------------
-- 9. Equipment guard used by booking RPCs (count-based, so not expressible as EXCLUDE)
-- -------------------------------------------------------------------------------------
-- Locks the pool row (callers lock pools in ascending id order to avoid deadlocks), then checks
-- that qty − (overlapping live bookings + overlapping camp holds) ≥ p_qty. Raises on shortage.
create or replace function lock_pool_and_check(p_pool text, p_during tstzrange, p_qty int, p_exclude_booking uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_qty  int;
  v_used int;
begin
  select qty into v_qty from equipment_pools where id = p_pool for update;
  if not found then
    raise exception 'avail.noEquipmentAtBase';
  end if;

  select coalesce(sum(be.qty), 0) into v_used
  from booking_equipment be
  join bookings b on b.id = be.booking_id
  where be.pool_id = p_pool
    and b.status in ('pending_payment', 'booked', 'completed', 'no_show')
    and (p_exclude_booking is null or b.id <> p_exclude_booking)
    and b.during && p_during;

  select v_used + coalesce(sum(bq.qty), 0) into v_used
  from block_equipment bq
  join slot_blocks sb on sb.id = bq.block_id
  where bq.pool_id = p_pool and sb.during && p_during;

  if v_qty - v_used < p_qty then
    raise exception 'avail.noEquipment' using detail = greatest(v_qty - v_used, 0)::text;
  end if;
end;
$$;

-- Sketch of the booking RPC contract (body omitted in this proposal):
--   book_lesson(p_client uuid, p_base text, p_sport text, p_level skill_level, p_type lesson_type,
--               p_participants jsonb, p_start timestamptz, p_product product_kind,
--               p_instructor uuid, p_package uuid, p_use_credit boolean, p_pay text)
--   returns bookings
--   1. app_can(current_app_role(), 'booking.create_for_client') or is_my_client(p_client) + season/open gate
--   2. waivers present for every registered participant (clients online), BR-WVR-06
--   3. join an open group session (lock it FOR UPDATE, check seats) or insert a new session
--      (the exclusion constraint rejects a busy instructor)
--   4. lock_pool_and_check() for each pool the sport needs, ascending pool id
--   5. insert booking, participants, booking_equipment, tab_entries, package/credit rows
--   6. online: insert payment_intents + status 'pending_payment' with hold_expires_at
--   7. insert notifications (N-01, N-02, N-14)

-- -------------------------------------------------------------------------------------
-- 10. Row-level security
-- -------------------------------------------------------------------------------------
alter table settings              enable row level security;
alter table bases                 enable row level security;
alter table sports                enable row level security;
alter table sport_bases           enable row level security;
alter table sport_equipment       enable row level security;
alter table equipment_pools       enable row level security;
alter table price_rows            enable row level security;
alter table rental_prices         enable row level security;
alter table menu_items            enable row level security;
alter table umbrella_spots        enable row level security;
alter table expense_categories    enable row level security;
alter table instructors           enable row level security;
alter table instructor_bases      enable row level security;
alter table instructor_sports     enable row level security;
alter table staff_users           enable row level security;
alter table clients               enable row level security;
alter table client_levels         enable row level security;
alter table client_notes          enable row level security;
alter table waivers               enable row level security;
alter table sessions              enable row level security;
alter table packages              enable row level security;
alter table bookings              enable row level security;
alter table booking_participants  enable row level security;
alter table booking_equipment     enable row level security;
alter table credits               enable row level security;
alter table payments              enable row level security;
alter table tab_entries           enable row level security;
alter table payment_intents       enable row level security;
alter table cash_closes           enable row level security;
alter table expenses              enable row level security;
alter table umbrella_reservations enable row level security;
alter table cowork_visits         enable row level security;
alter table events                enable row level security;
alter table event_signups         enable row level security;
alter table slot_blocks           enable row level security;
alter table block_sports          enable row level security;
alter table block_equipment       enable row level security;
alter table multisport_checkins   enable row level security;
alter table notifications         enable row level security;
alter table audit_log             enable row level security;
alter table app_permissions       enable row level security;

-- 10.1 Public catalogue: readable by everyone (the client site works before login);
--      writable only with settings.manage (manager).
create policy catalogue_read on bases           for select to anon, authenticated using (true);
create policy catalogue_read on sports          for select to anon, authenticated using (active);
create policy catalogue_read on sport_bases     for select to anon, authenticated using (true);
create policy catalogue_read on sport_equipment for select to anon, authenticated using (true);
create policy catalogue_read on price_rows      for select to anon, authenticated using (true);
create policy catalogue_read on rental_prices   for select to anon, authenticated using (true);
create policy catalogue_read on menu_items      for select to anon, authenticated using (active or current_app_role() in ('manager', 'reception'));
create policy catalogue_read on umbrella_spots  for select to anon, authenticated using (active);
create policy catalogue_read on events          for select to anon, authenticated using (status <> 'cancelled' or current_app_role() <> 'client');
create policy catalogue_read on settings        for select to anon, authenticated using (true);

create policy catalogue_write on bases           for all to authenticated using (app_can(current_app_role(), 'settings.manage')) with check (app_can(current_app_role(), 'settings.manage'));
create policy catalogue_write on sports          for all to authenticated using (app_can(current_app_role(), 'settings.manage')) with check (app_can(current_app_role(), 'settings.manage'));
create policy catalogue_write on equipment_pools for all to authenticated using (app_can(current_app_role(), 'settings.manage')) with check (app_can(current_app_role(), 'settings.manage'));
create policy catalogue_write on price_rows      for all to authenticated using (app_can(current_app_role(), 'settings.manage')) with check (app_can(current_app_role(), 'settings.manage'));
create policy catalogue_write on rental_prices   for all to authenticated using (app_can(current_app_role(), 'settings.manage')) with check (app_can(current_app_role(), 'settings.manage'));
create policy catalogue_write on menu_items      for all to authenticated using (app_can(current_app_role(), 'settings.manage')) with check (app_can(current_app_role(), 'settings.manage'));
create policy catalogue_write on settings        for update to authenticated using (app_can(current_app_role(), 'settings.manage')) with check (app_can(current_app_role(), 'settings.manage'));
create policy events_write    on events          for all to authenticated using (app_can(current_app_role(), 'event.manage')) with check (app_can(current_app_role(), 'event.manage'));

-- 10.2 Staff-only master data.
create policy staff_read on equipment_pools   for select to authenticated using (current_app_role() <> 'client');
create policy staff_read on instructors       for select to anon, authenticated using (active);   -- names shown for "choose instructor"
create policy staff_read on instructor_bases  for select to anon, authenticated using (true);
create policy staff_read on instructor_sports for select to anon, authenticated using (true);
create policy staff_read on staff_users       for select to authenticated using (current_app_role() <> 'client');
create policy staff_read on app_permissions   for select to authenticated using (true);
create policy staff_read on expense_categories for select to authenticated using (app_can(current_app_role(), 'expense.create'));

-- 10.3 Clients: staff see all live profiles; a client sees himself and his children.
create policy clients_staff on clients for select to authenticated
  using (app_can(current_app_role(), 'client.view_full'));
create policy clients_self on clients for select to authenticated
  using (is_my_client(id));
create policy clients_self_update on clients for update to authenticated
  using (is_my_client(id)) with check (is_my_client(id));
create policy clients_staff_update on clients for update to authenticated
  using (app_can(current_app_role(), 'client.edit')) with check (app_can(current_app_role(), 'client.edit'));

create policy levels_read on client_levels for select to authenticated
  using (current_app_role() <> 'client' or is_my_client(client_id));
create policy levels_write on client_levels for all to authenticated
  using (app_can(current_app_role(), 'client.level')) with check (app_can(current_app_role(), 'client.level'));

-- Notes are never visible to clients (BR-CLI-06).
create policy notes_staff on client_notes for select to authenticated
  using (app_can(current_app_role(), 'client.note'));
create policy notes_insert on client_notes for insert to authenticated
  with check (app_can(current_app_role(), 'client.note') and author_id = current_staff_id());

-- Waivers: read by staff and the signer; never deleted by clients (no delete policy at all).
create policy waivers_read on waivers for select to authenticated
  using (current_app_role() <> 'client' or is_my_client(client_id));

-- 10.4 Schedule and bookings: staff read all; clients read their own. Writes only via RPCs.
create policy sessions_staff on sessions for select to authenticated
  using (app_can(current_app_role(), 'schedule.view_all'));
create policy sessions_client on sessions for select to authenticated
  using (exists (select 1 from bookings b where b.session_id = sessions.id and is_my_client(b.client_id)));

create policy bookings_staff on bookings for select to authenticated
  using (app_can(current_app_role(), 'schedule.view_all'));
create policy bookings_client on bookings for select to authenticated
  using (is_my_client(client_id));

create policy participants_read on booking_participants for select to authenticated
  using (exists (select 1 from bookings b where b.id = booking_id
                 and (app_can(current_app_role(), 'schedule.view_all') or is_my_client(b.client_id))));
create policy booking_equipment_staff on booking_equipment for select to authenticated
  using (current_app_role() <> 'client');

create policy packages_read on packages for select to authenticated
  using (current_app_role() <> 'client' or is_my_client(client_id));
create policy credits_read on credits for select to authenticated
  using (current_app_role() in ('manager', 'reception') or is_my_client(client_id));

create policy blocks_read on slot_blocks for select to authenticated using (current_app_role() <> 'client');
create policy blocks_write on slot_blocks for all to authenticated
  using (app_can(current_app_role(), 'block.manage')) with check (app_can(current_app_role(), 'block.manage'));
create policy block_sports_read on block_sports for select to authenticated using (current_app_role() <> 'client');
create policy block_equipment_read on block_equipment for select to authenticated using (current_app_role() <> 'client');

-- 10.5 Money. Manager: everything. Reception: own base, today + anything still unpaid.
--      Instructor: nothing (paid/unpaid comes from bookings.paid_by). Client: own rows.
create policy tab_manager on tab_entries for select to authenticated
  using (app_can(current_app_role(), 'finance.history'));
create policy tab_reception on tab_entries for select to authenticated
  using (current_app_role() = 'reception' and (payment_id is null or (base_id = current_staff_base() and day = current_date)));
create policy tab_client on tab_entries for select to authenticated
  using (client_id is not null and is_my_client(client_id));

create policy payments_manager on payments for select to authenticated
  using (app_can(current_app_role(), 'finance.history'));
create policy payments_reception on payments for select to authenticated
  using (current_app_role() = 'reception' and base_id = current_staff_base() and day = current_date);
create policy payments_client on payments for select to authenticated
  using (client_id is not null and is_my_client(client_id));
create policy payments_refund on payments for update to authenticated
  using (app_can(current_app_role(), 'payment.refund')) with check (app_can(current_app_role(), 'payment.refund'));

create policy intents_client on payment_intents for select to authenticated
  using (is_my_client(client_id) or app_can(current_app_role(), 'finance.history'));

create policy cash_close_read on cash_closes for select to authenticated
  using (app_can(current_app_role(), 'finance.history')
         or (current_app_role() = 'reception' and base_id = current_staff_base()));
create policy cash_close_insert on cash_closes for insert to authenticated
  with check (app_can(current_app_role(), 'cash.close')
              and (current_app_role() = 'manager' or base_id = current_staff_base())
              and by_user = current_staff_id());

-- Expenses: reception may enter, only the manager may see (BR-REP-05).
create policy expenses_insert on expenses for insert to authenticated
  with check (app_can(current_app_role(), 'expense.create') and by_user = current_staff_id());
create policy expenses_read on expenses for select to authenticated
  using (app_can(current_app_role(), 'expense.view'));

-- 10.6 Umbrellas, co-working, events, MultiSport.
create policy umbrella_staff on umbrella_reservations for all to authenticated
  using (app_can(current_app_role(), 'umbrella.manage')) with check (app_can(current_app_role(), 'umbrella.manage'));
create policy umbrella_client_read on umbrella_reservations for select to authenticated
  using (client_id is not null and is_my_client(client_id));
-- Public availability of spots without personal data is served by a view (not shown).

create policy cowork_staff on cowork_visits for all to authenticated
  using (app_can(current_app_role(), 'cowork.manage')) with check (app_can(current_app_role(), 'cowork.manage'));
create policy cowork_client on cowork_visits for select to authenticated using (is_my_client(client_id));

create policy signups_staff on event_signups for all to authenticated
  using (app_can(current_app_role(), 'event.manage')) with check (app_can(current_app_role(), 'event.manage'));
create policy signups_client on event_signups for select to authenticated using (is_my_client(client_id));

create policy multisport_staff_read on multisport_checkins for select to authenticated
  using (app_can(current_app_role(), 'multisport.checkin'));
create policy multisport_staff_insert on multisport_checkins for insert to authenticated
  with check (app_can(current_app_role(), 'multisport.checkin') and by_user = current_staff_id());
-- Delete only within the undo window (BR-RENT-13); afterwards the row is immutable.
create policy multisport_undo on multisport_checkins for delete to authenticated
  using (app_can(current_app_role(), 'multisport.checkin')
         and at > now() - make_interval(mins => (select multisport_undo_minutes from settings)));

-- 10.7 Notifications and audit.
create policy notif_client on notifications for select to authenticated
  using (audience = 'client' and to_client is not null and is_my_client(to_client));
create policy notif_staff on notifications for select to authenticated
  using (current_app_role() = 'manager'
         or (current_app_role() = 'reception' and (to_base = current_staff_base() or to_staff = current_staff_id()))
         or (current_app_role() = 'instructor' and to_staff = current_staff_id()));

create policy audit_manager on audit_log for select to authenticated
  using (app_can(current_app_role(), 'audit.view'));

-- -------------------------------------------------------------------------------------
-- 11. Audit trigger (NFR-AUD-01)
-- -------------------------------------------------------------------------------------
create or replace function audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (actor, actor_role, table_name, row_id, action, old_data, new_data)
  values (
    auth.uid(),
    current_app_role(),
    tg_table_name,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id', ''),
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_bookings    after insert or update or delete on bookings    for each row execute function audit_row();
create trigger audit_sessions    after insert or update or delete on sessions    for each row execute function audit_row();
create trigger audit_tab_entries after insert or update or delete on tab_entries for each row execute function audit_row();
create trigger audit_payments    after insert or update or delete on payments    for each row execute function audit_row();
create trigger audit_credits     after insert or update or delete on credits     for each row execute function audit_row();
create trigger audit_packages    after insert or update or delete on packages    for each row execute function audit_row();
create trigger audit_clients     after update or delete on clients               for each row execute function audit_row();
create trigger audit_waivers     after insert or update or delete on waivers     for each row execute function audit_row();
create trigger audit_cash_closes after insert or update or delete on cash_closes for each row execute function audit_row();
create trigger audit_settings    after update on settings                        for each row execute function audit_row();

-- -------------------------------------------------------------------------------------
-- 12. Grants: money/availability tables are read via RLS, written only via RPCs
-- -------------------------------------------------------------------------------------
revoke insert, update, delete on sessions, bookings, booking_participants, booking_equipment,
  packages, credits, payments, tab_entries, payment_intents, waivers from authenticated, anon;
grant update (refunded, refunded_at, note) on payments to authenticated;  -- refund mark, RLS-limited to the manager
