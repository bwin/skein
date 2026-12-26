// Stage: a turn's `result` event. Model windows, task cost, denials.
import type { ResultEvent } from '../types'
import type { BuildState } from './build-state'
import { numberValue, toRecord } from './values'

export function addResult(state: BuildState, result: ResultEvent): void {
  const cost = numberValue(result.total_cost_usd)

  for (const [key, value] of Object.entries(toRecord(result.modelUsage) ?? {})) {
    const window = numberValue(toRecord(value)?.contextWindow)
    if (window !== null && window > 0) state.modelWindows.set(key, window)
  }

  const parentToolUseId = (result as Record<string, unknown>).parent_tool_use_id
  if (typeof parentToolUseId === 'string' && parentToolUseId) {
    const task = state.tasksByToolUse.get(parentToolUseId)
    if (task && cost !== null) task.costUsd = cost
  }

  const denied = Array.isArray(result.permission_denials)
    ? result.permission_denials
    : []
  for (const denial of denied) {
    if (!denial.tool_use_id) continue
    state.denials[denial.tool_use_id] = {
      toolName: denial.tool_name ?? 'tool',
      message: 'Denied by policy',
    }
  }
}
