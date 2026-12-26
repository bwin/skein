import type { Arrival } from './types'

/** How many events have arrived by `timeMs` on the capture's clock. */
export function cursorAt(arrivals: readonly Arrival[], offset: number, timeMs: number): number {
  const target = timeMs + offset
  let low = 0
  let high = arrivals.length
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (arrivals[mid].t <= target) low = mid + 1
    else high = mid
  }
  return low
}
