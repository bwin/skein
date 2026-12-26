import type { McpConsentOutcome, McpConsentSelection } from './mcp-types'

/**
 * The project MCP gate around a POST that may start a session process: a
 * draft's create, or a send to a session without a process (decision 39).
 */
export interface ConsentGate {
  /** The decision before the first POST; `cancelled` makes no POST. */
  ask: () => Promise<McpConsentOutcome>
  /**
   * A stale 428/409 answer: decide again from the server's fresh inspection.
   * Returns null for any other error, which is then thrown as is.
   */
  reask: (error: unknown) => Promise<McpConsentOutcome> | null
}

function selection(outcome: McpConsentOutcome): McpConsentSelection | null {
  return outcome && typeof outcome === 'object' ? outcome : null
}

/**
 * Run one consent-gated POST. `approved` runs once, after the first decision
 * and before the first POST. A stale answer re-opens the sheet once and
 * retries; a cancel at either point makes no further POST.
 */
export async function postWithConsent<T>(
  gate: ConsentGate,
  post: (consent: McpConsentSelection | null) => Promise<T>,
  approved?: () => void,
): Promise<T | 'cancelled'> {
  const first = await gate.ask()
  if (first === 'cancelled') return 'cancelled'
  approved?.()
  try {
    return await post(selection(first))
  } catch (error) {
    const retry = gate.reask(error)
    if (!retry) throw error
    const next = await retry
    if (next === 'cancelled') return 'cancelled'
    return post(selection(next))
  }
}
