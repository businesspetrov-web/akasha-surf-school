// app/composables/useRun.ts
// The single way a page changes data: call a domain function with the live db and the current
// actor, show the translated error as a toast when the rule says no, return the value on success.
//
//   const run = useRun()
//   const booking = run((db, actor) => cancelBooking(db, actor, id), "Отменено.")
import { toast } from "vue-sonner"
import type { Db, Result } from "@/types/domain"
import type { Actor } from "@/lib/domain/core"
import { useDb } from "@/stores/db"
import { useSession } from "@/stores/session"
import { useI18n } from "./useI18n"

export function useRun() {
  const dbs = useDb()
  const session = useSession()
  const { t } = useI18n()

  return function run<T>(fn: (db: Db, actor: Actor) => Result<T>, successKeyOrText?: string): T | null {
    const actor = session.actor
    if (!actor) {
      toast.error(t("common.forbidden"))
      return null
    }
    let res: Result<T>
    try {
      res = fn(dbs.db, actor)
    } catch (e) {
      console.error("[run] unexpected error", e)
      toast.error(String(e))
      return null
    }
    if (!res.ok) {
      toast.error(t(res.error, res.params))
      return null
    }
    if (successKeyOrText) toast.success(t(successKeyOrText))
    return res.value
  }
}
