// app/lib/domain/access.ts
// Instructor access toggles (Settings → Instructor access). Unset = allowed, so data saved before
// the setting existed keeps working. Only instructors are restricted; reception and manager never.
import type { Db, Result, Settings } from "@/types/domain"
import { fail, ok, type Actor } from "./core"

export type AccessKey = keyof NonNullable<Settings["instructorAccess"]>
export const ACCESS_KEYS: AccessKey[] = ["canMoveLessons", "canTransfer", "canSetLevels", "seesOwnPaidStatus", "canReportOutcome"]

export function instructorCan(db: Db, key: AccessKey): boolean {
  return db.settings.instructorAccess?.[key] ?? true
}

// For domain functions: refuses an instructor when the manager switched the permission off.
export function instructorGate(db: Db, actor: Actor, key: AccessKey): Result<true> {
  if (actor.role !== "instructor") return ok(true)
  return instructorCan(db, key) ? ok(true) : fail("access.instructorDenied")
}
