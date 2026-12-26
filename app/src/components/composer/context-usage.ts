import { formatPercentNumber, formatTokens } from '../../format'
import type { ContextMeter } from '../../model'

/** More than 150k used tokens is worth a warning, whatever the window. */
const WARN_TOKENS = 150_000
const OVER_PERCENT = 95

export type UsageTone = 'is-normal' | 'is-warn' | 'is-over' | 'is-unknown'

export interface ContextUsage {
  tone: UsageTone
  /** Null until a result has reported the window. */
  percent: number | null
  used: string
  window: string
  percentText: string | null
}

function toneOf(used: number, window: number, percent: number): UsageTone {
  if (percent >= OVER_PERCENT || used >= window) return 'is-over'
  return used > WARN_TOKENS ? 'is-warn' : 'is-normal'
}

/** How full the context window is, as numbers and as printed text. */
export function contextUsage({ used, window, percent }: ContextMeter): ContextUsage {
  if (used === null || window === null || window <= 0) {
    const none = formatTokens(null)
    return {
      tone: 'is-unknown',
      percent: null,
      used: none,
      window: none,
      percentText: null,
    }
  }
  const share = percent ?? (used / window) * 100
  return {
    tone: toneOf(used, window, share),
    percent: share,
    used: formatTokens(used),
    window: formatTokens(window),
    percentText: `${formatPercentNumber(Math.max(0, share))}%`,
  }
}
