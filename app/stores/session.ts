// app/stores/session.ts
// Who is "logged in" (demo persona) and in which language. Production replaces the persona
// picker with Supabase Auth; roles and permissions stay the same.
import { defineStore } from "pinia"
import { computed, ref, watch } from "vue"
import type { BaseId, Lang, Role } from "@/types/domain"
import type { Actor } from "@/lib/domain/core"
import { useDb } from "./db"

const KEY = "akasha-demo:session"

interface Saved {
  userId: string | null
  role: Role | null
  lang: Lang
  baseId: BaseId
}

function read(): Saved {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { userId: null, role: null, lang: "bg", baseId: "perla", ...(JSON.parse(raw) as Partial<Saved>) }
  } catch {
    /* private mode */
  }
  return { userId: null, role: null, lang: "bg", baseId: "perla" }
}

function localStorageHasSession(): boolean {
  try {
    return localStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

export const useSession = defineStore("session", () => {
  const saved = read()
  const userId = ref<string | null>(saved.userId)
  const role = ref<Role | null>(saved.role)
  const lang = ref<Lang>(saved.lang)
  const baseId = ref<BaseId>(saved.baseId) // the base staff currently work at (reception is fixed to its own)

  watch([userId, role, lang, baseId], () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ userId: userId.value, role: role.value, lang: lang.value, baseId: baseId.value }))
    } catch {
      /* private mode */
    }
  })

  const dbs = useDb()
  // A first-time visitor gets the school's default language (Settings → Language).
  if (!localStorageHasSession()) lang.value = dbs.db.settings.defaultLang ?? "bg"

  const staffUser = computed(() => (role.value && role.value !== "client" ? dbs.db.staff.find((s) => s.id === userId.value) : undefined))
  const client = computed(() => (role.value === "client" ? dbs.db.clients.find((c) => c.id === userId.value && !c.deleted) : undefined))
  const isStaff = computed(() => !!staffUser.value)
  const isClient = computed(() => !!client.value)

  const actor = computed<Actor | null>(() => {
    if (staffUser.value) return { role: staffUser.value.role, id: staffUser.value.id, name: staffUser.value.name }
    if (client.value) return { role: "client", id: client.value.id, name: `${client.value.firstName} ${client.value.lastName}` }
    return null
  })

  // The instructor record behind an instructor login (for "my lessons").
  const instructorId = computed(() => staffUser.value?.instructorId ?? null)

  function loginStaff(id: string): void {
    const u = dbs.db.staff.find((s) => s.id === id)
    if (!u) return
    userId.value = u.id
    role.value = u.role
    if (u.baseId) baseId.value = u.baseId
  }

  function loginClient(id: string): void {
    userId.value = id
    role.value = "client"
  }

  function logout(): void {
    userId.value = null
    role.value = null
  }

  return { userId, role, lang, baseId, staffUser, client, isStaff, isClient, actor, instructorId, loginStaff, loginClient, logout }
})
