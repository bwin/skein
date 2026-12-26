/**
 * `m:ss.t` for a position on a capture's clock. The study keeps its own: the
 * app shows no replay clock, so `format.ts` has no place for it.
 */
export function formatClock(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100)
  const minutes = Math.floor(tenths / 600)
  const seconds = Math.floor((tenths % 600) / 10)
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths % 10}`
}
