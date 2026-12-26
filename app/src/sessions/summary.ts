import { numberValue } from '../model/values'
import { userEventKey } from '../transcript-attachments'
import type { ResultEvent } from '../types'
import type { LoadedSession, SessionMeta } from './types'

/** Turn count and the best known cumulative cost for a session. */
export function summarizeSession(
  meta: SessionMeta | null,
  loaded: LoadedSession | null | undefined,
) {
  let turns = 0
  let resultCost: number | null = null
  let isError = false

  for (const entry of loaded?.events ?? []) {
    const event = entry.event
    if (event.type === 'user') {
      const user = event as {
        parent_tool_use_id?: string | null
      }
      if (
        (user.parent_tool_use_id ?? null) === null &&
        userEventKey(event)
      ) {
        turns += 1
      }
      continue
    }
    if (event.type !== 'result') continue
    const result = event as ResultEvent
    const cost = numberValue(result.total_cost_usd)
    if (cost !== null && (resultCost === null || cost > resultCost)) resultCost = cost
    if (result.is_error === true) isError = true
  }

  const knownCosts = [meta?.costUsd ?? null, resultCost].filter(
    (value): value is number => value !== null && Number.isFinite(value),
  )
  // Costs are cumulative. A later aborted result reports $0; never let it
  // lower a total we have already seen.
  const costUsd = knownCosts.length ? Math.max(...knownCosts) : null

  return { turns, costUsd, isError }
}
