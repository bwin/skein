// Header stats (decision 25): one selector for the main session and for a
// subagent branch, so both headers read the same figures the same way.
//
//   agents  descendants of the scope, never the scope itself
//   tokens  the task's `total_tokens`, else its context use; for the whole
//           session, the summed result usage, else the context use
//   calls   the task's reported `tool_uses`, else the counted tool calls
//
// Pure functions of the model; no store, no component.
import { getTaskCost, getTaskUsage } from '../model'
import type { Entry, ReplayModel, TaskInfo } from '../model'

export interface HeaderStats {
  /** `null` when no event carried a cost. */
  cost: number | null
  /** `null` when neither usage nor a context reading exists. */
  tokens: number | null
  /** Assistant turns. */
  turns: number
  /** Text blocks. */
  messages: number
  /** Descendant agents. */
  agents: number
  calls: number
}

function finite(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/** Text blocks, assistant turns (a run of assistant text between prompts) and tool calls. */
export function countEntries(entries: readonly Entry[]): {
  messages: number
  turns: number
  calls: number
} {
  let messages = 0
  let turns = 0
  let calls = 0
  let inTurn = false
  for (const entry of entries) {
    if (entry.kind === 'text') {
      messages += 1
      if (entry.role === 'user') inTurn = false
      else if (!inTurn) {
        turns += 1
        inTurn = true
      }
      continue
    }
    if (entry.kind === 'tool' || entry.kind === 'task') calls += 1
  }
  return { messages, turns, calls }
}

/**
 * Agents below `taskId`, or every agent when `taskId` is `null`. Only
 * `local_agent` tasks count, so a background shell task is not an agent.
 */
export function countDescendantAgents(
  tasks: Record<string, TaskInfo>,
  taskId: string | null,
): number {
  const all = Object.values(tasks)
  const isAgent = (task: TaskInfo) => task.taskType === 'local_agent'
  if (taskId === null) return all.filter(isAgent).length

  const seen = new Set<string>([taskId])
  const stack = [taskId]
  let count = 0
  while (stack.length > 0) {
    const current = stack.pop()
    for (const task of all) {
      if (task.parentTaskId !== current || seen.has(task.taskId)) continue
      seen.add(task.taskId)
      stack.push(task.taskId)
      if (isAgent(task)) count += 1
    }
  }
  return count
}

/** Result usage summed over a session's events; `null` before the first result. */
export function sumResultTokens(
  events: readonly { event: { type?: string; usage?: unknown } }[],
): number | null {
  let total = 0
  let seen = false
  for (const { event } of events) {
    if (event.type !== 'result') continue
    const usage = event.usage as Record<string, unknown> | undefined
    if (!usage) continue
    total +=
      finite(usage.input_tokens) +
      finite(usage.cache_read_input_tokens) +
      finite(usage.cache_creation_input_tokens) +
      finite(usage.output_tokens)
    seen = true
  }
  return seen ? total : null
}

/**
 * Stats of one subagent branch. The cost comes from the task, never estimated.
 */
export function selectBranchStats(
  model: ReplayModel,
  task: TaskInfo,
): HeaderStats {
  const usage = getTaskUsage(task)
  const counted = countEntries(model.branches[task.toolUseId]?.entries ?? [])
  return {
    cost: getTaskCost(task),
    tokens: usage?.total_tokens ?? task.context.used,
    turns: counted.turns,
    messages: counted.messages,
    agents: countDescendantAgents(model.tasks, task.taskId),
    calls: usage?.tool_uses ?? counted.calls,
  }
}

/**
 * Stats of the whole session. `turns`, `messages` and `cost` come from the
 * session summary and the event counts, which the model does not carry.
 */
export function selectSessionStats(
  model: ReplayModel,
  input: {
    cost: number | null
    turns: number
    messages: number
    /** `sumResultTokens` of the loaded events. */
    resultTokens: number | null
    /** The index's agent count; used only while the model has no agents yet. */
    indexedAgents?: number
  },
): HeaderStats {
  return {
    cost: input.cost,
    tokens: input.resultTokens ?? model.context.used,
    turns: input.turns,
    messages: input.messages,
    agents:
      countDescendantAgents(model.tasks, null) || (input.indexedAgents ?? 0),
    calls: countEntries(model.entries).calls,
  }
}

function hasText(content: unknown): boolean {
  if (typeof content === 'string') return content.trim() !== ''
  if (!Array.isArray(content)) return false
  return content.some(
    (block: { type?: unknown; text?: unknown } | null) =>
      block?.type === 'text' &&
      typeof block.text === 'string' &&
      block.text.trim() !== '',
  )
}

/** A user message of files and no text is a message too, live and after a reload. */
function hasFiles(event: unknown): boolean {
  const { skein_attachments: files, skein_attachment_count: count } = event as {
    skein_attachments?: unknown
    skein_attachment_count?: unknown
  }
  return (Array.isArray(files) && files.length > 0) || (typeof count === 'number' && count > 0)
}

/** User and assistant events with text or files, those of subagents included. */
export function countMessages(events: { event: { type?: string } }[]): number {
  let messages = 0
  for (const { event } of events) {
    if (event.type !== 'user' && event.type !== 'assistant') continue
    const { message } = event as { message?: { content?: unknown } }
    if (hasText(message?.content) || (event.type === 'user' && hasFiles(event))) messages += 1
  }
  return messages
}
