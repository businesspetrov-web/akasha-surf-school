// app/types/domain.ts
// The domain model of the Akasha Surf School system. In the prototype these records live in the
// browser (localStorage); docs/architecture.md maps each one to a Postgres table for production.

export type Lang = "bg" | "en"
export interface L10n {
  bg: string
  en: string
}

export type BaseId = "perla" | "silistar"
export type Level = "beginner" | "intermediate" | "advanced"
export type LessonType = "individual" | "group"
export type Product = "single" | "pack4" | "pack7"
export type SportId = "surf" | "windsurf" | "sup" | "sup_yoga" | "yoga" | "swimming" | "kayak" | "diving"
export type EquipKind = "surf_board" | "windsurf_board" | "windsurf_sail" | "sup_board" | "kayak"
export type Tier = "beginner" | "advanced" | null
export type Role = "manager" | "reception" | "instructor" | "client"

export interface Base {
  id: BaseId
  name: L10n
  beach: L10n
  open: string // "09:00"
  close: string // "19:00"
  hasCamera: boolean
  weakInternet: boolean
}

export interface Sport {
  id: SportId
  name: L10n
  icon: string // lucide icon name
  bases: BaseId[]
  durationMin: number
  lesson: boolean // bookable as a lesson
  rental: boolean // rentable without an instructor
  groupOnly: boolean
  groupMax: number // max participants in one group session
  equipment: EquipKind[] // what one participant takes (windsurf = board + sail)
  tiered: boolean // board pool split beginner/advanced
  multisport: boolean
  kidsFriendly: boolean
  flatPrice?: number // e.g. diving €120 per person, no level/type pricing
}

export interface EquipmentPool {
  id: string
  baseId: BaseId
  kind: EquipKind
  tier: Tier
  qty: number
}

export interface Instructor {
  id: string
  name: string
  baseIds: BaseId[]
  sports: SportId[]
  phone: string
  color: string
  active: boolean
  daysOff?: string[] // YYYY-MM-DD dates the instructor does not work (no lessons can be booked)
  commission?: { individual: number; group: number } // % of the lesson revenue, by lesson type
}

export interface StaffUser {
  id: string
  name: string
  role: Exclude<Role, "client">
  baseId: BaseId | null
  instructorId: string | null
  email: string
}

export interface ClientNote {
  id: string
  at: string
  author: string
  text: string
}

export interface Discount {
  kind: "percent" | "amount"
  value: number
  note: string
}

export interface Client {
  id: string
  firstName: string
  lastName: string
  email: string
  phone: string
  birthDate: string // YYYY-MM-DD
  weightKg: number | null
  emergencyContact: string
  lang: Lang
  parentId: string | null // child sub-profile of a parent account
  levels: Partial<Record<SportId, Level>>
  notes: ClientNote[] // staff only, never shown to the client
  noShows: number
  discount: Discount | null
  createdAt: string
  deleted: boolean
}

// One lesson occurrence: an instructor, a time, a sport. Group sessions are joinable until full.
export interface Session {
  id: string
  baseId: BaseId
  sportId: SportId
  level: Level
  type: LessonType
  date: string
  start: string // "HH:MM"
  durationMin: number
  instructorId: string
  status: "scheduled" | "done" | "cancelled"
  note: string
  rebookUnlocked: boolean // weather: reception lets the client pick a new slot himself
}

export type PaidBy = "online" | "package" | "credit" | "cash" | "multisport" | "unpaid"
export type BookingStatus = "booked" | "completed" | "cancelled" | "no_show"

export interface EquipUse {
  poolId: string
  qty: number
}

export interface Participant {
  clientId: string | null
  name: string
  email: string
  invited: boolean
  registered: boolean
}

export interface Booking {
  id: string
  code: string // AK-1001
  kind: "lesson" | "rental"
  baseId: BaseId
  sportId: SportId
  level: Level
  sessionId: string | null
  clientId: string // payer / organizer
  participants: Participant[]
  seats: number
  date: string
  start: string
  durationMin: number | null // null = open rental (on site only)
  equipment: EquipUse[]
  price: number
  paidBy: PaidBy
  packageId: string | null
  instructorChosen: boolean
  instructorConfirmed: boolean
  insurance: boolean
  status: BookingStatus
  source: "online" | "reception" | "phone"
  createdAt: string
  createdBy: string
  cancelledAt: string | null
  returnedAt: string | null // rentals
}

export interface Package {
  id: string
  clientId: string
  sportId: SportId
  level: Level
  type: LessonType
  hours: number
  usedHours: number
  purchasedOn: string
  validUntil: string
  price: number
}

export interface Credit {
  id: string
  clientId: string
  amount: number
  used: number
  reason: string
  createdAt: string
  expiresOn: string // always the season end
}

export interface Waiver {
  id: string
  clientId: string
  season: number
  kind: "adult" | "child"
  signedAt: string
  signedBy: string
  lang: Lang
}

export type Source = "lesson" | "rental" | "cafe" | "coworking" | "umbrella" | "event" | "insurance" | "advance" | "other"

// A line on a client's single running tab (or an anonymous quick sale when clientId is null).
export interface TabEntry {
  id: string
  clientId: string | null
  baseId: BaseId
  date: string
  at: string
  source: Source
  description: string
  amount: number
  refId: string | null
  paymentId: string | null
}

export interface Payment {
  id: string
  clientId: string | null
  baseId: BaseId
  date: string
  at: string
  amount: number
  method: "cash" | "online" | "credit"
  channel: "card" | "apple_pay" | "google_pay" | null
  entryIds: string[]
  by: string
  refunded: boolean
  note: string
}

export interface MenuItem {
  id: string
  category: "coffee" | "soft" | "food" | "bar"
  name: L10n
  price: number
  active: boolean
}

export interface UmbrellaSpot {
  id: string
  baseId: BaseId
  number: number
  kind: "set" | "shade"
  price: number
  row: number
  col: number
}

export interface UmbrellaReservation {
  id: string
  spotId: string
  date: string
  clientId: string | null
  name: string
  phone: string
  arriveBy: string // "HH:MM"; the spot is released 60 min later unless extended
  extendedUntil: string | null
  status: "reserved" | "occupied" | "released" | "cancelled"
  source: "online" | "phone" | "reception"
  paid: boolean
}

export interface CoworkVisit {
  id: string
  clientId: string
  baseId: BaseId
  date: string
  pass: "day" | "pack"
  freeCoffeeTaken: boolean
}

export interface SurfEvent {
  id: string
  title: L10n
  description: L10n
  baseId: BaseId
  date: string
  start: string
  durationMin: number
  capacity: number
  price: number
  boardRentalPrice: number
  status: "open" | "closed" | "cancelled"
}

export interface EventSignup {
  id: string
  eventId: string
  clientId: string
  bringOwnBoard: boolean
  paid: "online" | "onsite"
  createdAt: string
}

// Blocked time: bad weather, a camp, maintenance. Blocks the slot at a base, optionally only
// some sports, and optionally holds equipment (camps).
export interface SlotBlock {
  id: string
  baseId: BaseId
  date: string
  start: string
  end: string
  kind: "block" | "camp"
  sports: SportId[] // empty = all sports
  equipment: EquipUse[]
  reason: string
  createdBy: string
}

export interface MultisportCheckin {
  id: string
  clientId: string | null
  name: string
  sportId: SportId
  baseId: BaseId
  date: string
  at: string
  by: string
}

export interface CashClose {
  id: string
  baseId: BaseId
  date: string
  expected: number
  counted: number
  difference: number
  note: string
  by: string
  at: string
}

export interface Expense {
  id: string
  date: string
  baseId: BaseId
  category: string
  amount: number
  note: string
  by: string
}

export interface Notification {
  id: string
  at: string
  channel: "email" | "sms" | "app"
  audience: "client" | "reception" | "manager" | "instructor"
  to: string
  subject: string
  body: string
  refId: string | null
}

export interface PriceRow {
  sportId: SportId
  level: Level
  type: LessonType
  single: number // per person per session
  pack4: number // 4 hours within 5 days
  pack7: number // 7 hours within 10 days
}

export interface RentalPrice {
  kind: EquipKind
  tier: Tier
  hour: number
  day: number
}

export interface Settings {
  demoNow: string // the prototype's clock, ISO local "YYYY-MM-DDTHH:MM"
  season: number
  seasonStart: string
  seasonEnd: string
  onlineBookingOpen: boolean
  instructorChoiceFee: number
  rentalInsuranceFee: number
  coworkSeats: number
  coworkDayPrice: number
  coworkPackPrice: number
  cancelHours: number
  umbrellaHoldMinutes: number
  multisportUndoMinutes: number
  showTransferToClient: boolean
  expenseCategories: string[]
  // --- added for the SchedulAI-inspired release (all optional so older saved data still loads)
  timeZone?: string
  defaultLang?: Lang
  paymentMethods?: { cash: boolean; card: boolean; applePay: boolean; googlePay: boolean; bankTransfer: boolean }
  instructorAccess?: { canMoveLessons: boolean; canTransfer: boolean; canSetLevels: boolean; seesOwnPaidStatus: boolean; canReportOutcome: boolean }
  rentalDeposit?: number // default cash deposit per rented item, €
}

// ---- SchedulAI-inspired release ------------------------------------------------------------

// A submission of the public registration form (signed). Staff review it and approve it into a new
// client profile or link it to an existing one.
export interface Registration {
  id: string
  createdAt: string
  firstName: string
  lastName: string
  email: string
  phone: string
  birthDate: string
  lang: Lang
  baseId: BaseId | null
  stayFrom: string | null
  stayTo: string | null
  sports: SportId[]
  level: Level
  lessonsWanted: number
  notes: string
  children: { firstName: string; lastName: string; birthDate: string }[]
  signature: string // data URL of the drawn signature
  waiverAccepted: boolean
  status: "pending" | "approved" | "linked" | "rejected"
  clientId: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  reviewNote: string
}

// When a client is in town (trip dates), tracked separately from the days he can take lessons.
export interface Stay {
  id: string
  clientId: string
  baseId: BaseId | null
  from: string
  to: string
  accommodation: string
  lessonsWanted: number
  note: string
}

export interface LessonAvailability {
  id: string
  clientId: string
  date: string
  part: "morning" | "afternoon" | "all"
  note: string
}

export interface FollowUp {
  id: string
  clientId: string
  title: string
  due: string
  assignedTo: string | null // staff user id
  done: boolean
  doneAt: string | null
  createdBy: string
  createdAt: string
}

// What the instructor reports after a lesson; the admin confirms the final amount.
export interface LessonReport {
  id: string
  sessionId: string
  reportedBy: string // staff user id
  reportedAt: string
  actualMin: number
  taught: string
  topics: string[]
  levelSuggestions: { clientId: string; level: Level }[]
  status: "reported" | "confirmed"
  confirmedBy: string | null
  confirmedAt: string | null
  adjustments: { bookingId: string; original: number; final: number }[]
}

export interface Deposit {
  id: string
  bookingId: string
  clientId: string
  baseId: BaseId
  amount: number
  method: "cash" | "card"
  takenAt: string
  takenBy: string
  status: "held" | "refunded" | "retained"
  settledAt: string | null
  settledBy: string | null
  note: string
}

export interface InventoryItem {
  id: string
  baseId: BaseId
  poolId: string | null // the bookable pool this stock belongs to, if any
  category: "board" | "sail" | "wetsuit" | "lycra" | "vest" | "paddle" | "kayak" | "accessory"
  name: string
  size: string
  qty: number
  condition: "good" | "worn" | "repair"
  note: string
}

export interface CommissionClose {
  id: string
  instructorId: string
  month: string // YYYY-MM
  lessons: number
  hours: number
  revenue: number
  amount: number
  savedAt: string
  savedBy: string
}

export interface Db {
  version: number
  settings: Settings
  bases: Base[]
  sports: Sport[]
  pools: EquipmentPool[]
  instructors: Instructor[]
  staff: StaffUser[]
  clients: Client[]
  sessions: Session[]
  bookings: Booking[]
  packages: Package[]
  credits: Credit[]
  waivers: Waiver[]
  tab: TabEntry[]
  payments: Payment[]
  menu: MenuItem[]
  spots: UmbrellaSpot[]
  umbrellaReservations: UmbrellaReservation[]
  cowork: CoworkVisit[]
  events: SurfEvent[]
  eventSignups: EventSignup[]
  blocks: SlotBlock[]
  multisport: MultisportCheckin[]
  cashCloses: CashClose[]
  expenses: Expense[]
  notifications: Notification[]
  prices: PriceRow[]
  rentalPrices: RentalPrice[]
  counters: { booking: number }
  registrations: Registration[]
  stays: Stay[]
  availability: LessonAvailability[]
  followUps: FollowUp[]
  lessonReports: LessonReport[]
  deposits: Deposit[]
  inventory: InventoryItem[]
  commissionCloses: CommissionClose[]
}

// Every domain action returns a value or a translatable error — never throws for business rules.
export type Result<T> = { ok: true; value: T } | { ok: false; error: string; params?: Record<string, string | number> }
