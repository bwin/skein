// The fixture clock. Every fixture time is an offset from one instant, and a
// fixture page runs its own clock from that instant, so "2m ago" reads the same
// today and next year. The visual baseline freezes the browser at this instant
// too (`FIXED_TIME` in scripts/visual-baseline/freeze.mjs).

export const FIXTURE_NOW = Date.UTC(2026, 0, 15, 12, 0, 0)

const MINUTE = 60_000

export function minutesAgo(minutes: number): number {
  return FIXTURE_NOW - minutes * MINUTE
}

let installed = false

/**
 * Start this page's `Date` at `FIXTURE_NOW`. It still advances in real time;
 * only "now" moves. Timers and `performance.now()` are untouched.
 */
export function installFixtureClock(): void {
  if (installed) return
  installed = true
  const RealDate = Date
  const offset = FIXTURE_NOW - RealDate.now()
  const now = () => RealDate.now() + offset
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) =>
      Reflect.construct(target, args.length === 0 ? [now()] : args, newTarget),
    apply: () => new RealDate(now()).toString(),
    get: (target, key, receiver) =>
      key === 'now' ? now : Reflect.get(target, key, receiver),
  })
}
