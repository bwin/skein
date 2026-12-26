// What one `buildModel` run collects. Every stage reads and fills this record;
// nothing here outlives the run.
import { normalizeWhitespace } from '../format'
import { EMPTY_CONTEXT } from './types'
import type {
  Branch,
  ContextMeter,
  DenialInfo,
  Entry,
  TaskInfo,
  ToolEntry,
} from './types'

export interface BuildState {
  rootEntries: Entry[]
  branches: Map<string, Branch>
  tasks: Map<string, TaskInfo>
  tasksByToolUse: Map<string, TaskInfo>
  entryByToolUse: Map<string, ToolEntry>
  denials: Record<string, DenialInfo>
  eventCounts: Record<string, number>
  context: ContextMeter
  /** Context window per model id, from the session's results. */
  modelWindows: Map<string, number>
  /** Model of the latest main-thread request. */
  mainModel: string | null
}

export function createBuildState(): BuildState {
  return {
    rootEntries: [],
    branches: new Map(),
    tasks: new Map(),
    tasksByToolUse: new Map(),
    entryByToolUse: new Map(),
    denials: {},
    eventCounts: {},
    context: { ...EMPTY_CONTEXT },
    modelWindows: new Map(),
    mainModel: null,
  }
}

export function ensureBranch(state: BuildState, toolUseId: string): Branch {
  const existing = state.branches.get(toolUseId)
  if (existing) return existing
  const branch: Branch = { toolUseId, entries: [] }
  state.branches.set(toolUseId, branch)
  return branch
}

/** The entry list an event belongs to: the main thread or its task's branch. */
export function targetFor(
  state: BuildState,
  parentToolUseId: string | null,
): Entry[] {
  if (!parentToolUseId) return state.rootEntries
  return ensureBranch(state, parentToolUseId).entries
}

/**
 * The first text of a branch is the task prompt again, which is already
 * verbatim on the fork card.
 */
export function repeatsTaskPrompt(
  state: BuildState,
  parentToolUseId: string | null,
  target: Entry[],
  text: string,
): boolean {
  if (!parentToolUseId || target.length > 0) return false
  const task = state.tasksByToolUse.get(parentToolUseId)
  return (
    task !== undefined &&
    normalizeWhitespace(task.prompt) === normalizeWhitespace(text)
  )
}
