// app/data/catalog.ts
// Master data. Everything confirmed in the interview is used as-is; everything the school still
// has to send (full price list, exact inventory, café menu, umbrella plan) is a DEMO PLACEHOLDER and
// is marked so in docs/BRD.md §Open items.
import type {
  Base,
  EquipmentPool,
  Instructor,
  Level,
  LessonType,
  MenuItem,
  PriceRow,
  RentalPrice,
  Settings,
  Sport,
  SportId,
  StaffUser,
  UmbrellaSpot,
} from "@/types/domain"

export const BASES: Base[] = [
  {
    id: "perla",
    name: { bg: "Перла (Приморско)", en: "Perla (Primorsko)" },
    beach: { bg: "Плаж Перла — основна база", en: "Perla beach — main base" },
    open: "09:00",
    close: "19:00",
    hasCamera: true,
    weakInternet: false,
  },
  {
    id: "silistar",
    name: { bg: "Силистар", en: "Silistar" },
    beach: { bg: "Плаж Силистар — малка база", en: "Silistar beach — small base" },
    open: "09:00",
    close: "19:00",
    hasCamera: false,
    weakInternet: true,
  },
]

export const SPORTS: Sport[] = [
  { id: "surf", name: { bg: "Сърф", en: "Surf" }, icon: "Waves", bases: ["perla", "silistar"], durationMin: 60, lesson: true, rental: true, groupOnly: false, groupMax: 6, equipment: ["surf_board"], tiered: true, multisport: true, kidsFriendly: true },
  { id: "windsurf", name: { bg: "Уиндсърф", en: "Windsurf" }, icon: "Sailboat", bases: ["perla"], durationMin: 60, lesson: true, rental: true, groupOnly: false, groupMax: 4, equipment: ["windsurf_board", "windsurf_sail"], tiered: true, multisport: true, kidsFriendly: true },
  { id: "sup", name: { bg: "SUP", en: "SUP" }, icon: "Anchor", bases: ["perla", "silistar"], durationMin: 60, lesson: true, rental: true, groupOnly: false, groupMax: 8, equipment: ["sup_board"], tiered: false, multisport: true, kidsFriendly: true },
  { id: "sup_yoga", name: { bg: "SUP Йога", en: "SUP Yoga" }, icon: "Flower2", bases: ["perla"], durationMin: 90, lesson: true, rental: false, groupOnly: true, groupMax: 8, equipment: ["sup_board"], tiered: false, multisport: false, kidsFriendly: false },
  { id: "yoga", name: { bg: "Йога", en: "Yoga" }, icon: "Sun", bases: ["perla"], durationMin: 90, lesson: true, rental: false, groupOnly: true, groupMax: 12, equipment: [], tiered: false, multisport: false, kidsFriendly: false },
  { id: "swimming", name: { bg: "Плуване", en: "Swimming" }, icon: "Droplets", bases: ["perla"], durationMin: 90, lesson: true, rental: false, groupOnly: false, groupMax: 6, equipment: [], tiered: false, multisport: false, kidsFriendly: true },
  { id: "kayak", name: { bg: "Каяк", en: "Kayak" }, icon: "Ship", bases: ["perla", "silistar"], durationMin: 60, lesson: false, rental: true, groupOnly: false, groupMax: 6, equipment: ["kayak"], tiered: false, multisport: true, kidsFriendly: true },
  { id: "diving", name: { bg: "Водолазно спускане", en: "Intro dive" }, icon: "Fish", bases: ["perla"], durationMin: 180, lesson: true, rental: false, groupOnly: false, groupMax: 4, equipment: [], tiered: false, multisport: false, kidsFriendly: true, flatPrice: 120 },
]

export const POOLS: EquipmentPool[] = [
  { id: "perla-surf-beg", baseId: "perla", kind: "surf_board", tier: "beginner", qty: 10 },
  { id: "perla-surf-adv", baseId: "perla", kind: "surf_board", tier: "advanced", qty: 6 },
  { id: "perla-ws-beg", baseId: "perla", kind: "windsurf_board", tier: "beginner", qty: 6 },
  { id: "perla-ws-adv", baseId: "perla", kind: "windsurf_board", tier: "advanced", qty: 4 },
  { id: "perla-sail", baseId: "perla", kind: "windsurf_sail", tier: null, qty: 8 },
  { id: "perla-sup", baseId: "perla", kind: "sup_board", tier: null, qty: 12 },
  { id: "perla-kayak", baseId: "perla", kind: "kayak", tier: null, qty: 6 },
  { id: "sil-surf-beg", baseId: "silistar", kind: "surf_board", tier: "beginner", qty: 6 },
  { id: "sil-surf-adv", baseId: "silistar", kind: "surf_board", tier: "advanced", qty: 4 },
  { id: "sil-sup", baseId: "silistar", kind: "sup_board", tier: null, qty: 6 },
  { id: "sil-kayak", baseId: "silistar", kind: "kayak", tier: null, qty: 4 },
]

export const INSTRUCTORS: Instructor[] = [
  { id: "ins-iva", name: "Ива Стоянова", baseIds: ["perla"], sports: ["surf", "sup", "sup_yoga", "yoga"], phone: "+359 888 100 201", color: "#2bb3b1", active: true },
  { id: "ins-martin", name: "Мартин Георгиев", baseIds: ["perla"], sports: ["windsurf", "surf"], phone: "+359 888 100 202", color: "#6d5bd0", active: true },
  { id: "ins-bobi", name: "Борислав Ангелов", baseIds: ["perla"], sports: ["surf", "sup", "swimming"], phone: "+359 888 100 203", color: "#e08a2e", active: true },
  { id: "ins-desi", name: "Десислава Николова", baseIds: ["perla"], sports: ["yoga", "sup_yoga", "swimming", "sup"], phone: "+359 888 100 204", color: "#d0506d", active: true },
  { id: "ins-stefan", name: "Стефан Райков", baseIds: ["perla"], sports: ["diving"], phone: "+359 888 100 205", color: "#2e7fe0", active: true },
  { id: "ins-kaloyan", name: "Калоян Тодоров", baseIds: ["silistar"], sports: ["surf", "sup"], phone: "+359 888 100 206", color: "#3a9a4e", active: true },
  { id: "ins-nina", name: "Нина Попова", baseIds: ["silistar", "perla"], sports: ["surf", "sup"], phone: "+359 888 100 207", color: "#b0892a", active: true },
]

export const STAFF: StaffUser[] = [
  { id: "st-manager", name: "Ани Маринова", role: "manager", baseId: null, instructorId: null, email: "manager@akasha.demo" },
  { id: "st-rec-perla", name: "Виктория Колева", role: "reception", baseId: "perla", instructorId: null, email: "perla@akasha.demo" },
  { id: "st-rec-silistar", name: "Петър Димов", role: "reception", baseId: "silistar", instructorId: null, email: "silistar@akasha.demo" },
  { id: "st-ins-iva", name: "Ива Стоянова", role: "instructor", baseId: "perla", instructorId: "ins-iva", email: "iva@akasha.demo" },
  { id: "st-ins-kaloyan", name: "Калоян Тодоров", role: "instructor", baseId: "silistar", instructorId: "ins-kaloyan", email: "kaloyan@akasha.demo" },
]

// DEMO PLACEHOLDER prices per person, in euro. Level decides the board (beginner board with a
// centreboard is cheaper), group is ~30% cheaper, packages carry a volume discount.
const BASE_PRICE: Partial<Record<SportId, number>> = { surf: 45, windsurf: 55, sup: 35, sup_yoga: 30, yoga: 20, swimming: 30 }
const LEVEL_FACTOR: Record<Level, number> = { beginner: 1, intermediate: 1.15, advanced: 1.25 }
const round5 = (n: number): number => Math.round(n / 5) * 5

export function buildPrices(): PriceRow[] {
  const rows: PriceRow[] = []
  for (const sport of SPORTS) {
    const base = BASE_PRICE[sport.id]
    if (!sport.lesson || base === undefined) continue
    for (const level of ["beginner", "intermediate", "advanced"] as Level[]) {
      for (const type of ["individual", "group"] as LessonType[]) {
        if (sport.groupOnly && type === "individual") continue
        const single = round5(base * LEVEL_FACTOR[level] * (type === "group" ? 0.7 : 1))
        rows.push({ sportId: sport.id, level, type, single, pack4: round5(single * 4 * 0.9), pack7: round5(single * 7 * 0.82) })
      }
    }
  }
  return rows
}

export const RENTAL_PRICES: RentalPrice[] = [
  { kind: "surf_board", tier: "beginner", hour: 15, day: 50 },
  { kind: "surf_board", tier: "advanced", hour: 20, day: 65 },
  { kind: "windsurf_board", tier: "beginner", hour: 20, day: 70 },
  { kind: "windsurf_board", tier: "advanced", hour: 25, day: 85 },
  { kind: "windsurf_sail", tier: null, hour: 10, day: 30 },
  { kind: "sup_board", tier: null, hour: 15, day: 45 },
  { kind: "kayak", tier: null, hour: 15, day: 45 },
]

// DEMO PLACEHOLDER menu — the school sends the real one (4 categories confirmed).
export const MENU: MenuItem[] = [
  { id: "m-espresso", category: "coffee", name: { bg: "Еспресо", en: "Espresso" }, price: 2, active: true },
  { id: "m-cappuccino", category: "coffee", name: { bg: "Капучино", en: "Cappuccino" }, price: 3, active: true },
  { id: "m-freddo", category: "coffee", name: { bg: "Фреди еспресо", en: "Freddo espresso" }, price: 3.5, active: true },
  { id: "m-tea", category: "coffee", name: { bg: "Чай", en: "Tea" }, price: 2, active: true },
  { id: "m-water", category: "soft", name: { bg: "Минерална вода", en: "Water" }, price: 1.5, active: true },
  { id: "m-lemonade", category: "soft", name: { bg: "Домашна лимонада", en: "Homemade lemonade" }, price: 4, active: true },
  { id: "m-juice", category: "soft", name: { bg: "Фреш портокал", en: "Fresh orange" }, price: 5, active: true },
  { id: "m-cola", category: "soft", name: { bg: "Кола", en: "Cola" }, price: 2.5, active: true },
  { id: "m-toast", category: "food", name: { bg: "Тост", en: "Toast" }, price: 5, active: true },
  { id: "m-bowl", category: "food", name: { bg: "Смути боул", en: "Smoothie bowl" }, price: 8, active: true },
  { id: "m-sandwich", category: "food", name: { bg: "Сандвич", en: "Sandwich" }, price: 6.5, active: true },
  { id: "m-icecream", category: "food", name: { bg: "Сладолед", en: "Ice cream" }, price: 3, active: true },
  { id: "m-beer", category: "bar", name: { bg: "Бира", en: "Beer" }, price: 3.5, active: true },
  { id: "m-wine", category: "bar", name: { bg: "Вино (чаша)", en: "Wine (glass)" }, price: 5, active: true },
  { id: "m-mojito", category: "bar", name: { bg: "Мохито", en: "Mojito" }, price: 8, active: true },
  { id: "m-aperol", category: "bar", name: { bg: "Аперол шприц", en: "Aperol spritz" }, price: 8, active: true },
]

// 10 sets (umbrella + 2 sunbeds, €15/day) + 3 shades (sunbed + pouf, €20/day) at Perla.
// DEMO PLACEHOLDER layout until the school sends the numbered plan.
export function buildSpots(): UmbrellaSpot[] {
  const spots: UmbrellaSpot[] = []
  for (let n = 1; n <= 10; n++) {
    spots.push({ id: `sp-${n}`, baseId: "perla", number: n, kind: "set", price: 15, row: n <= 5 ? 1 : 2, col: ((n - 1) % 5) + 1 })
  }
  for (let n = 11; n <= 13; n++) {
    spots.push({ id: `sp-${n}`, baseId: "perla", number: n, kind: "shade", price: 20, row: 3, col: n - 10 })
  }
  return spots
}

export const SETTINGS: Settings = {
  demoNow: "2026-07-15T09:30",
  season: 2026,
  seasonStart: "2026-06-01",
  seasonEnd: "2026-09-30",
  onlineBookingOpen: true,
  instructorChoiceFee: 10,
  rentalInsuranceFee: 6,
  coworkSeats: 8,
  coworkDayPrice: 12,
  coworkPackPrice: 50,
  cancelHours: 24,
  umbrellaHoldMinutes: 60,
  multisportUndoMinutes: 15,
  showTransferToClient: true,
  timeZone: "Europe/Sofia",
  defaultLang: "bg",
  paymentMethods: { cash: true, card: true, applePay: true, googlePay: true, bankTransfer: false },
  instructorAccess: { canMoveLessons: true, canTransfer: true, canSetLevels: true, seesOwnPaidStatus: true, canReportOutcome: true },
  rentalDeposit: 50,
  expenseCategories: ["Гориво", "Ремонт на екипировка", "Консумативи кафене", "Заплати", "Наем", "Маркетинг", "Други"],
}
