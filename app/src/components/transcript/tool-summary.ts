// What a tool row and a tool group say about their calls.
import type { ToolEntry } from '../../model'
import { stringField } from '../../model'
import { isCommandTool } from '../../tool-kinds'
import { formatToolName, type ToolDisplayName } from '../../tool-names'
import { countOf } from './count-of'

/** The value of `data-mm-status` on a tool row or group; the minimap reads it. */
type ToolStatus = 'running' | 'failed' | 'async' | 'completed'

export function toolStatus(entry: ToolEntry): ToolStatus {
  if (!entry.result) return 'running'
  if (entry.result.isError) return 'failed'
  return entry.result.asyncLaunched ? 'async' : 'completed'
}

/** The most urgent status of the group's calls. */
export function toolGroupStatus(entries: ToolEntry[]): ToolStatus {
  const statuses = entries.map(toolStatus)
  return (
    (['failed', 'running', 'async'] as const).find((status) =>
      statuses.includes(status),
    ) ?? 'completed'
  )
}

/** The call's command line, or an empty string when it has none. */
export function commandText(entry: ToolEntry): string {
  if (!isCommandTool(entry.name)) return ''
  return stringField(entry.input, 'command') || stringField(entry.input, 'script')
}

export interface ToolGroupSummaryItem extends ToolDisplayName {
  count: number
}

/**
 * Count calls by the raw tool name. Two servers exposing the same tool stay
 * separate because the key is the whole `mcp__<server>__<tool>` name; only the
 * rendered label comes from `formatToolName`.
 */
export function toolGroupSummary(entries: ToolEntry[]): ToolGroupSummaryItem[] {
  const items = new Map<string, ToolGroupSummaryItem>()
  for (const entry of entries) {
    const existing = items.get(entry.name)
    if (existing) {
      existing.count += 1
      continue
    }
    items.set(entry.name, { ...formatToolName(entry.name), count: 1 })
  }
  return Array.from(items.values())
}

/** Pretty summary used by the head tooltip and its aria label. */
export function toolGroupSummaryText(items: ToolGroupSummaryItem[]): string {
  return items.map((item) => `${item.display} ×${item.count}`).join(' · ')
}

/** The visible head is a compact stack of mono fragments; the name spells it. */
export function toolGroupLabel(
  calls: number,
  thoughts: number,
  failed: number,
  denied: number,
  summary: string,
): string {
  const parts = [countOf(calls, 'tool call')]
  if (summary) parts.push(summary)
  if (thoughts > 0) parts.push(countOf(thoughts, 'thought'))
  if (failed > 0) parts.push(`${failed} failed`)
  if (denied > 0) parts.push(`${denied} denied`)
  return parts.join(', ')
}
