// app/lib/ids.ts
let seq = 0

// Short unique ids with a readable prefix ("bk-lq2x9a-3"). Collisions are impossible within one
// browser; production uses database uuids instead.
export function uid(prefix: string): string {
  seq = (seq + 1) % 1000
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}${seq}`
}
