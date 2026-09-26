// app/lib/domain/notify.ts
// One pipeline for every notification. The prototype only records them in an outbox that staff can
// read; production sends e-mail (Resend) / SMS from the same records. `subject` is an i18n key,
// `body` is short free data (amounts, times) the UI shows next to it.
import type { Db, Notification } from "@/types/domain"
import { uid } from "@/lib/ids"
import { stamp } from "./core"

export function notify(db: Db, n: Omit<Notification, "id" | "at">): Notification {
  const rec: Notification = { id: uid("ntf"), at: stamp(db), ...n }
  db.notifications.unshift(rec)
  if (db.notifications.length > 500) db.notifications.length = 500
  return rec
}
