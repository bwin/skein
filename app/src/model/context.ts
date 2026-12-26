// Context-window use: prompt tokens of a request over the window of its model.
import type { AssistantEvent, ReplayEvent, ResultEvent } from '../types'
import { toRecord } from './values'

/**
 * Prompt tokens of one API request: input + cache read + cache write. When
 * `iterations` exists, use the last non-advisor/non-compaction iteration.
 * Top-level `result.usage` sums every request, so callers must only pass an
 * iteration-aware usage object here.
 */
export function promptTokenCount(value: unknown): number | null {
  const usage = toRecord(value)
  if (!usage) return null
  const sum = (record: Record<string, unknown>) =>
    (typeof record.input_tokens === 'number' ? record.input_tokens : 0) +
    (typeof record.cache_read_input_tokens === 'number'
      ? record.cache_read_input_tokens
      : 0) +
    (typeof record.cache_creation_input_tokens === 'number'
      ? record.cache_creation_input_tokens
      : 0)

  const base = sum(usage)
  const iterations = Array.isArray(usage.iterations) ? usage.iterations : null
  if (base === 0 || !iterations) return base

  for (let index = iterations.length - 1; index >= 0; index -= 1) {
    const item = toRecord(iterations[index])
    if (!item || item.type === 'advisor_message' || item.type === 'compaction') {
      continue
    }
    if (typeof item.input_tokens !== 'number') break
    return sum(item)
  }
  return base
}

function contextWindowFrom(
  value: unknown,
  preferredModel: string | null,
): { window: number; model: string } | null {
  const record = toRecord(value)
  if (!record) return null
  const keys = preferredModel ? [preferredModel, ...Object.keys(record)] : Object.keys(record)
  const seen = new Set<string>()
  for (const key of keys) {
    if (seen.has(key)) continue
    seen.add(key)
    const entry = toRecord(record[key])
    if (!entry) continue
    const window = typeof entry.contextWindow === 'number' ? entry.contextWindow : null
    if (window !== null && Number.isFinite(window) && window > 0) {
      return { window, model: key }
    }
  }
  return null
}

interface ContextDelta {
  used?: number
  window?: number
  /** Main-thread model id seen on a request event. */
  requestModel?: string
  /** `modelUsage` key that supplied the window. */
  windowModel?: string
}

/**
 * Usage fields carried by one event, main thread only. A `result` may supply the
 * window but never `used`: its top-level usage sums every request in the turn.
 */
export function contextUpdateFrom(
  event: ReplayEvent,
  currentModel: string | null,
): ContextDelta {
  const record = toRecord(event)
  if (!record) return {}
  const parent =
    typeof record.parent_tool_use_id === 'string' ? record.parent_tool_use_id : null
  if (parent || record.isSidechain === true) return {}

  if (event.type === 'stream_event') {
    const inner = toRecord(record.event)
    if (!inner) return {}
    if (inner.type === 'message_start') {
      const message = toRecord(inner.message)
      const model = typeof message?.model === 'string' ? message.model : null
      if (model === '<synthetic>') return {}
      const used = promptTokenCount(message?.usage)
      return {
        ...(used !== null && used > 0 ? { used } : {}),
        ...(model ? { requestModel: model } : {}),
      }
    }
    if (inner.type === 'message_delta') {
      const used = promptTokenCount(inner.usage)
      return used !== null && used > 0 ? { used } : {}
    }
    return {}
  }

  if (event.type === 'assistant') {
    const message = toRecord((event as AssistantEvent).message)
    if (!message) return {}
    const model = typeof message.model === 'string' ? message.model : null
    if (model === '<synthetic>') return {}
    const used = promptTokenCount(message.usage)
    return {
      ...(used !== null && used > 0 ? { used } : {}),
      ...(model ? { requestModel: model } : {}),
    }
  }

  if (event.type === 'result') {
    const resultEvent = event as ResultEvent
    const match = contextWindowFrom(resultEvent.modelUsage, currentModel)
    return match ? { window: match.window, windowModel: match.model } : {}
  }

  return {}
}

/** `used / window * 100`, clamped to 0-100; null while either is unknown. */
export function contextPercent(
  used: number | null,
  window: number | null,
): number | null {
  return used !== null && window !== null && window > 0
    ? Math.min(100, Math.max(0, (used / window) * 100))
    : null
}
