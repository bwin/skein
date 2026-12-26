// Reading a task: its status, its hand-back, its usage and its place in the tree.
import type { TaskUsage } from '../types'
import type { ReplayModel, TaskInfo, TaskStatus, ToolEntry } from './types'
import { numberValue, toRecord } from './values'

export function asUsage(value: unknown): TaskUsage | null {
  const record = toRecord(value)
  if (!record) return null
  return {
    total_tokens: numberValue(record.total_tokens) ?? undefined,
    tool_uses: numberValue(record.tool_uses) ?? undefined,
    duration_ms: numberValue(record.duration_ms) ?? undefined,
  }
}

/** Only an explicit cost field counts; tokens are never converted to money. */
export function costFromUsage(value: unknown): number | null {
  const record = toRecord(value)
  if (!record) return null
  for (const key of [
    'cost_usd',
    'costUsd',
    'total_cost_usd',
    'totalCostUsd',
    'cost',
  ]) {
    const cost = numberValue(record[key])
    if (cost !== null) return cost
  }
  return null
}

/**
 * The one reading of a status word from the CLI, whichever event carried it.
 * Null for a word nobody knows.
 */
function statusFromWord(value: string): TaskStatus | null {
  const status = value.toLowerCase()
  if (status === 'completed' || status === 'complete' || status === 'done' || status === 'success') {
    return 'completed'
  }
  if (
    status === 'failed' ||
    status === 'error' ||
    status === 'killed' ||
    status === 'stopped' ||
    status === 'cancelled'
  ) {
    return 'failed'
  }
  if (status === 'running' || status === 'in_progress') return 'running'
  if (status === 'queued' || status === 'pending') return 'queued'
  return null
}

export function taskStatus(task: TaskInfo): TaskStatus {
  if (task.notificationStatus) {
    // A notification ends the task: what did not complete has failed.
    return statusFromWord(task.notificationStatus) === 'completed'
      ? 'completed'
      : 'failed'
  }
  if (task.isBackgrounded) return 'async-launched'
  if (task.updatedStatus) {
    const status = statusFromWord(task.updatedStatus)
    if (status) return status
  }
  return 'running'
}

export function isActiveStatus(status: TaskStatus): boolean {
  return status === 'queued' || status === 'running' || status === 'async-launched'
}

export interface ParsedHandback {
  summary: string | null
  usage: TaskUsage | null
  toolsUsed: string[] | null
}

export function parseTaskHandback(text: string | null | undefined): ParsedHandback | null {
  if (!text) return null
  const hasFrame = text.includes('[Subagent hand-back]') || text.includes('The report follows:')
  const usageMatch = text.match(
    /<usage>\s*subagent_tokens:\s*(\d+)\s*tool_uses:\s*(\d+)\s*duration_ms:\s*(\d+)\s*<\/usage>/,
  )
  if (!hasFrame && !usageMatch) return null

  let summary: string | null = null
  const marker = 'The report follows:'
  const markerIndex = text.indexOf(marker)
  if (markerIndex >= 0) {
    let body = text.slice(markerIndex + marker.length)
    body = body.replace(/^\r?\n/, '')

    const ends = [body.indexOf('\nagentId:'), body.indexOf('\n<usage>')].filter(
      (index) => index >= 0,
    )
    if (ends.length > 0) body = body.slice(0, Math.min(...ends))
    body = body
      .split(/\r?\n/)
      .map((line) => line.replace(/^ {2}/, ''))
      .join('\n')
      .trim()
    summary = body || null
  }

  const toolsMatch = text.match(
    /<tools-used-before-summary>([\s\S]*?)<\/tools-used-before-summary>/,
  )
  const toolsUsed = toolsMatch
    ? toolsMatch[1]
        .split(',')
        .map((tool) => tool.trim())
        .filter(Boolean)
    : null

  const usage = usageMatch
    ? {
        total_tokens: Number(usageMatch[1]),
        tool_uses: Number(usageMatch[2]),
        duration_ms: Number(usageMatch[3]),
      }
    : null

  return { summary, usage, toolsUsed }
}

export function getTaskSummary(task: TaskInfo | undefined, entry?: ToolEntry): string | null {
  if (task?.summary?.trim()) return task.summary
  const source = task?.resultText || entry?.result?.text || null
  return parseTaskHandback(source)?.summary ?? null
}

export function getTaskUsage(task: TaskInfo | undefined, entry?: ToolEntry): TaskUsage | null {
  if (!task) return parseTaskHandback(entry?.result?.text)?.usage ?? null
  if (task.finalUsage) return task.finalUsage
  const parsed = parseTaskHandback(task.resultText || entry?.result?.text)
  if (parsed?.usage) return parsed.usage
  return task.liveUsage
}

/** Task cost only when an event or usage block carried one; never estimated. */
export function getTaskCost(
  task: TaskInfo | undefined,
  entry?: ToolEntry,
): number | null {
  if (!task) return costFromUsage(parseTaskHandback(entry?.result?.text)?.usage)
  return (
    costFromUsage(task.finalUsage) ??
    task.costUsd ??
    costFromUsage(task.liveUsage)
  )
}

export function getTaskElapsedMs(task: TaskInfo | undefined, entry?: ToolEntry): number | null {
  if (!task) return parseTaskHandback(entry?.result?.text)?.usage?.duration_ms ?? null
  const usageMs = getTaskUsage(task, entry)?.duration_ms ?? null
  const heartbeatMs =
    task.heartbeatElapsed === null ? null : Math.round(task.heartbeatElapsed * 1_000)
  const active = isActiveStatus(taskStatus(task))

  if (active) {
    if (heartbeatMs !== null) {
      return usageMs === null ? heartbeatMs : Math.max(heartbeatMs, usageMs)
    }
    return usageMs
  }
  return usageMs ?? heartbeatMs
}

export function branchCallCount(model: ReplayModel, toolUseId: string): number {
  const branch = model.branches[toolUseId]
  if (!branch) return 0
  return branch.entries.filter((entry) => entry.kind === 'tool' || entry.kind === 'task').length
}

export function countAgentSubtree(tasks: Record<string, TaskInfo>, taskId: string): number {
  let count = 1
  const seen = new Set<string>()
  const stack = [taskId]
  while (stack.length > 0) {
    const current = stack.pop()
    if (!current || seen.has(current)) continue
    seen.add(current)
    for (const task of Object.values(tasks)) {
      if (task.parentTaskId === current && !seen.has(task.taskId)) {
        count += 1
        stack.push(task.taskId)
      }
    }
  }
  return count
}

export function taskAncestors(
  tasks: Record<string, TaskInfo>,
  taskId: string,
): TaskInfo[] {
  const chain: TaskInfo[] = []
  const seen = new Set<string>()
  let current: TaskInfo | undefined = tasks[taskId]
  while (current && !seen.has(current.taskId)) {
    seen.add(current.taskId)
    chain.unshift(current)
    current = current.parentTaskId ? tasks[current.parentTaskId] : undefined
  }
  return chain
}
