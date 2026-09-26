// app/stores/db.ts
// The prototype's "database": the whole Db object, reactive, persisted to localStorage. Every
// write goes through `run()`, which calls a pure domain function and toasts its error, so pages
// never mutate records directly. Production swaps this store for Supabase (docs/architecture.md).
import { defineStore } from "pinia"
import { ref, watch } from "vue"
import type { Db, Result } from "@/types/domain"
import { buildSeed, DB_VERSION } from "@/data/seed"

const KEY = "akasha-demo:db"

function load(): Db {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Db
      if (parsed.version === DB_VERSION) return parsed
    }
  } catch (e) {
    console.warn("[db] could not read saved demo data, reseeding", e)
  }
  return buildSeed()
}

export const useDb = defineStore("db", () => {
  const db = ref<Db>(load())

  let timer: ReturnType<typeof setTimeout> | null = null
  watch(
    db,
    (value) => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        try {
          localStorage.setItem(KEY, JSON.stringify(value))
        } catch (e) {
          console.warn("[db] could not save demo data", e)
        }
      }, 250)
    },
    { deep: true },
  )

  function reset(): void {
    db.value = buildSeed()
  }

  return { db, reset }
})
