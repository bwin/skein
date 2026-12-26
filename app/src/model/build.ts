// `buildModel`: one pass over the events, then three passes over the tasks.
import { normalizeWhitespace } from '../format'
import type {
  AssistantEvent,
  ReplayEvent,
  ResultEvent,
  SystemEvent,
  ToolProgressEvent,
  UserEvent,
} from '../types'
import { addAssistant, addUser } from './build-messages'
import { addResult } from './build-result'
import { createBuildState, type BuildState } from './build-state'
import { addSystem, addToolProgress } from './build-system'
import { contextPercent, contextUpdateFrom, promptTokenCount } from './context'
import type { ReplayModel, TaskInfo, TextEntry } from './types'

function readContext(state: BuildState, event: ReplayEvent): void {
  const delta = contextUpdateFrom(event, state.mainModel)
  if (delta.requestModel) state.mainModel = delta.requestModel
  if (delta.used !== undefined) state.context.used = delta.used
  if (delta.window !== undefined) {
    state.context.window = delta.window
    state.context.model = delta.windowModel ?? state.mainModel
  }
}

function addEvent(state: BuildState, event: ReplayEvent, index: number): void {
  const countKey =
    event.type === 'system' && event.subtype ? `system/${event.subtype}` : event.type
  state.eventCounts[countKey] = (state.eventCounts[countKey] ?? 0) + 1
  readContext(state, event)

  switch (event.type) {
    case 'assistant':
      return addAssistant(state, event as AssistantEvent, index)
    case 'user':
      return addUser(state, event as UserEvent, index)
    case 'system':
      return addSystem(state, event as SystemEvent, index)
    case 'tool_progress':
      return addToolProgress(state, event as ToolProgressEvent, index)
    case 'result':
      return addResult(state, event as ResultEvent)
  }
}

/**
 * A task notification summary and the child's final assistant message are the
 * same report. Keep the notification copy, drop the duplicate message text.
 */
function dropRepeatedReports(state: BuildState): void {
  for (const branch of state.branches.values()) {
    const task = state.tasksByToolUse.get(branch.toolUseId)
    if (!task?.summary) continue
    const summary = normalizeWhitespace(task.summary)
    if (!summary) continue

    const byMessage = new Map<string, TextEntry[]>()
    for (const entry of branch.entries) {
      if (entry.kind !== 'text' || entry.role !== 'assistant' || !entry.messageId) continue
      const group = byMessage.get(entry.messageId) ?? []
      group.push(entry)
      byMessage.set(entry.messageId, group)
    }

    const remove = new Set<string>()
    for (const group of byMessage.values()) {
      const combined = normalizeWhitespace(group.map((entry) => entry.text).join('\n'))
      if (combined === summary) {
        for (const entry of group) remove.add(entry.key)
      }
    }
    branch.entries = branch.entries.filter((entry) => !remove.has(entry.key))
  }
}

/**
 * A nested task's Agent tool_use sits inside its parent's branch. When the CLI
 * did not stamp parent_task_id, recover the link from that placement so the
 * rail can indent and the breadcrumb can name the real parent.
 */
function linkNestedTasks(state: BuildState): void {
  for (const task of state.tasks.values()) {
    if (task.parentTaskId) continue
    const entry = task.toolUseId ? state.entryByToolUse.get(task.toolUseId) : undefined
    const parentToolUseId = entry?.parentToolUseId ?? null
    if (!parentToolUseId) continue
    const parent = state.tasksByToolUse.get(parentToolUseId)
    if (parent && parent.taskId !== task.taskId) task.parentTaskId = parent.taskId
  }
  for (const task of state.tasks.values()) {
    if (!task.parentTaskId) continue
    const parent = state.tasks.get(task.parentTaskId)
    if (parent && task.spawnDepth <= parent.spawnDepth) {
      task.spawnDepth = parent.spawnDepth + 1
    }
  }
}

/**
 * Task-scoped model, effort and context come from the child's own assistant
 * events. The window is only used when the session result carried it for that
 * exact model; otherwise the context ring stays track-only.
 */
function readTaskContext(
  task: TaskInfo,
  events: ReplayEvent[],
  modelWindows: ReadonlyMap<string, number>,
): void {
  let used: number | null = null
  for (const event of events) {
    if (event.type !== 'assistant') continue
    const assistant = event as AssistantEvent
    if ((assistant.parent_tool_use_id ?? null) !== task.toolUseId) continue
    const record = assistant as Record<string, unknown>

    const rawModel = assistant.message?.model
    if (typeof rawModel === 'string') {
      const model = rawModel.trim()
      if (model && model !== '<synthetic>') task.model = model
    }

    const rawEffort =
      typeof record.perTurnEffort === 'string'
        ? record.perTurnEffort
        : typeof record.effort === 'string'
          ? record.effort
          : ''
    if (rawEffort.trim()) task.effort = rawEffort.trim()

    const prompt = promptTokenCount(assistant.message?.usage)
    if (prompt !== null && prompt > 0) used = prompt
  }

  const { context } = task
  context.used = used
  context.model = task.model
  context.window = task.model ? modelWindows.get(task.model) ?? null : null
  context.percent = contextPercent(context.used, context.window)
}

export function buildModel(events: ReplayEvent[]): ReplayModel {
  const state = createBuildState()
  for (let index = 0; index < events.length; index += 1) {
    addEvent(state, events[index], index)
  }

  dropRepeatedReports(state)
  linkNestedTasks(state)
  for (const task of state.tasks.values()) {
    readTaskContext(task, events, state.modelWindows)
  }
  const { context } = state
  context.percent = contextPercent(context.used, context.window)

  return {
    entries: state.rootEntries,
    branches: Object.fromEntries(state.branches),
    tasks: Object.fromEntries(state.tasks),
    tasksByToolUseId: Object.fromEntries(state.tasksByToolUse),
    denials: state.denials,
    context,
    eventCounts: state.eventCounts,
    eventCount: events.length,
  }
}
