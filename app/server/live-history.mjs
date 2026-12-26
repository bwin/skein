// What a session's live event buffer says, alone and merged with the events
// imported from disk.
import { userEventKey } from '../shared/history-key.mjs'
import { numberValue } from './values.mjs'

/** How many subagents a live event buffer started. */
export function uniqueLiveAgents(events) {
  const ids = new Set()
  for (const entry of events) {
    const event = entry.event
    if (
      event?.type === 'system' &&
      event.subtype === 'task_started' &&
      event.task_type === 'local_agent' &&
      typeof event.task_id === 'string'
    ) {
      ids.add(event.task_id)
    }
  }
  return ids.size
}

/** The highest cumulative cost a live event buffer reports, or null. */
export function lastResultCost(events) {
  let cost = null
  for (const entry of events) {
    if (entry.event?.type !== 'result') continue
    const value = numberValue(entry.event.total_cost_usd)
    // Costs are cumulative. An interrupted turn reports $0; keep the best
    // total instead of letting the latest result lower it.
    if (value !== null) cost = cost === null ? value : Math.max(cost, value)
  }
  return cost
}

/**
 * Merge imported disk events with a live buffer. UUID is the primary key.
 * A live local prompt has a `local-` uuid while the disk log stores the same
 * prompt under a real uuid, so local prompts are also matched by text against
 * the imported user messages.
 */
export function mergeHistory(imported, live) {
  const output = []
  const seen = new Set()
  const importedPromptCounts = new Map()

  for (const entry of imported) {
    const uuid = typeof entry.event?.uuid === 'string' ? entry.event.uuid : ''
    if (uuid) {
      if (seen.has(uuid)) continue
      seen.add(uuid)
    }
    if (entry.event?.type === 'user') {
      const key = userEventKey(entry.event)
      if (key) importedPromptCounts.set(key, (importedPromptCounts.get(key) ?? 0) + 1)
    }
    output.push(entry)
  }

  for (const entry of live) {
    const event = entry.event
    const uuid = typeof event?.uuid === 'string' ? event.uuid : ''
    if (uuid && seen.has(uuid)) continue
    if (uuid) seen.add(uuid)

    if (event?.skein_local === true && event.type === 'user') {
      const key = userEventKey(event)
      const count = importedPromptCounts.get(key) ?? 0
      if (count > 0) {
        importedPromptCounts.set(key, count - 1)
        continue
      }
    }
    output.push(entry)
  }

  return output
}

/**
 * The cost of a session with a process here: what the disk knew before this
 * process plus what it has spent. A total already known is never lowered: an
 * aborted result reports $0, and the index may know the true cumulative cost.
 * @returns {number | null | undefined} `meta.costUsd` when nothing is known.
 */
export function knownCost(meta, record) {
  const liveCost = record.lastResultCost ?? lastResultCost(record.live.state.events)
  const baseCost = record.baseCost ?? 0
  const totalCost = liveCost !== null ? baseCost + liveCost : baseCost > 0 ? baseCost : null
  if (totalCost === null) return meta.costUsd
  const known = numberValue(meta.costUsd)
  return known === null ? totalCost : Math.max(known, totalCost)
}
