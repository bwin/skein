import type { CompactionMetadata } from './types'
import { tokenCount, toRecord } from './values'

/**
 * Normalize the CLI's `compactMetadata` without inventing a field it did not
 * send. Trigger strings are trimmed; token/duration fields must be finite and
 * non-negative; an absent object yields all nulls and still marks a boundary.
 */
export function readCompactionMetadata(value: unknown): CompactionMetadata {
  const record = toRecord(value)
  const trigger =
    typeof record?.trigger === 'string' ? record.trigger.trim() : ''
  return {
    trigger: trigger || null,
    preTokens: tokenCount(record?.preTokens),
    postTokens: tokenCount(record?.postTokens),
    cumulativeDroppedTokens: tokenCount(record?.cumulativeDroppedTokens),
    durationMs: tokenCount(record?.durationMs),
    precomputed:
      typeof record?.precomputed === 'boolean' ? record.precomputed : null,
  }
}
