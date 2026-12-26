// Stage: system events. Task lifecycle, denials and the compaction seam.
import type { SystemEvent, TaskPatch, ToolProgressEvent } from '../types'
import { ensureBranch, targetFor, type BuildState } from './build-state'
import { readCompactionMetadata } from './compaction'
import { asUsage, costFromUsage } from './tasks'
import { EMPTY_CONTEXT, type TaskInfo } from './types'
import { numberValue, stringField, toRecord } from './values'

function addSeam(state: BuildState, system: SystemEvent, index: number): void {
  const record = system as Record<string, unknown>
  const parentToolUseId =
    typeof record.parent_tool_use_id === 'string' && record.parent_tool_use_id
      ? record.parent_tool_use_id
      : null
  const uuid = typeof system.uuid === 'string' ? system.uuid : ''
  targetFor(state, parentToolUseId).push({
    kind: 'seam',
    key: uuid ? `seam-${uuid}` : `seam-${index}`,
    order: index,
    metadata: readCompactionMetadata(record.compactMetadata),
  })
}

function newTask(
  taskId: string,
  toolUseId: string,
  description: string,
  index: number,
): TaskInfo {
  return {
    taskId,
    toolUseId,
    description: description || 'Untitled agent',
    subagentType: 'agent',
    spawnDepth: 1,
    isBackgrounded: false,
    taskType: 'local_agent',
    prompt: '',
    parentTaskId: null,
    progressDescription: '',
    lastToolName: '',
    liveUsage: null,
    finalUsage: null,
    updatedStatus: null,
    notificationStatus: null,
    summary: null,
    summaryIsReport: false,
    endTime: null,
    heartbeatElapsed: null,
    asyncLaunched: false,
    resultText: '',
    lastSeenOrder: index,
    spawnOrder: index,
    model: null,
    effort: null,
    costUsd: null,
    context: { ...EMPTY_CONTEXT },
  }
}

/** Copy what a `task_started` event says; an absent field keeps its value. */
function readStartedFields(task: TaskInfo, system: SystemEvent): void {
  if (typeof system.subagent_type === 'string') task.subagentType = system.subagent_type
  if (typeof system.spawn_depth === 'number') task.spawnDepth = system.spawn_depth
  if (typeof system.is_backgrounded === 'boolean') {
    task.isBackgrounded = system.is_backgrounded
  }
  if (typeof system.task_type === 'string') task.taskType = system.task_type
  if (typeof system.prompt === 'string') task.prompt = system.prompt
  if (typeof system.parent_task_id === 'string' && system.parent_task_id) {
    task.parentTaskId = system.parent_task_id
  }
  if (typeof system.model === 'string' && system.model.trim()) {
    const model = system.model.trim()
    if (model !== '<synthetic>') task.model = model
  }
  if (typeof system.effort === 'string' && system.effort.trim()) {
    task.effort = system.effort.trim()
  }
  const startedCost = costFromUsage(system)
  if (startedCost !== null) task.costUsd = startedCost
}

function startTask(state: BuildState, system: SystemEvent, index: number): void {
  if (system.task_type !== 'local_agent') return
  const taskId = typeof system.task_id === 'string' ? system.task_id : ''
  if (!taskId) return
  const toolUseId = typeof system.tool_use_id === 'string' ? system.tool_use_id : ''
  const priorEntry = toolUseId ? state.entryByToolUse.get(toolUseId) : undefined
  const description =
    typeof system.description === 'string'
      ? system.description
      : stringField(priorEntry?.input, 'description')

  const task =
    state.tasks.get(taskId) ?? newTask(taskId, toolUseId, description, index)
  task.toolUseId = toolUseId || task.toolUseId
  if (description) task.description = description
  readStartedFields(task, system)
  task.lastSeenOrder = index

  if (priorEntry?.result) {
    task.resultText = priorEntry.result.text
    if (priorEntry.result.asyncLaunched) {
      task.asyncLaunched = true
      task.isBackgrounded = true
    }
  }

  state.tasks.set(taskId, task)
  if (task.toolUseId) {
    state.tasksByToolUse.set(task.toolUseId, task)
    ensureBranch(state, task.toolUseId)
  }
}

function progressTask(state: BuildState, system: SystemEvent, index: number): void {
  const task = system.task_id ? state.tasks.get(system.task_id) : undefined
  if (!task) return
  if (typeof system.description === 'string') task.progressDescription = system.description
  if (typeof system.last_tool_name === 'string') task.lastToolName = system.last_tool_name
  const usage = asUsage(system.usage)
  if (usage) task.liveUsage = usage
  const usageCost = costFromUsage(system.usage)
  if (usageCost !== null) task.costUsd = usageCost
  task.lastSeenOrder = index
}

function updateTask(state: BuildState, system: SystemEvent, index: number): void {
  const task = system.task_id ? state.tasks.get(system.task_id) : undefined
  if (!task) return
  const patch: TaskPatch | null = toRecord(system.patch)
  if (patch && typeof patch.status === 'string') task.updatedStatus = patch.status
  if (patch && typeof patch.end_time === 'number') task.endTime = patch.end_time
  task.lastSeenOrder = index
}

function notifyTask(state: BuildState, system: SystemEvent, index: number): void {
  const task =
    (system.task_id ? state.tasks.get(system.task_id) : undefined) ??
    (system.tool_use_id ? state.tasksByToolUse.get(system.tool_use_id) : undefined)
  if (!task) return
  task.notificationStatus =
    typeof system.status === 'string' ? system.status : 'completed'
  if (typeof system.summary === 'string' && system.summary.trim()) {
    task.summary = system.summary
  }
  task.summaryIsReport = system.summary_is_report === true
  const usage = asUsage(system.usage)
  if (usage) task.finalUsage = usage
  const usageCost = costFromUsage(system.usage)
  if (usageCost !== null) task.costUsd = usageCost
  task.lastSeenOrder = index
}

function denyTool(state: BuildState, system: SystemEvent): void {
  const toolUseId = typeof system.tool_use_id === 'string' ? system.tool_use_id : ''
  if (!toolUseId) return
  state.denials[toolUseId] = {
    toolName: typeof system.tool_name === 'string' ? system.tool_name : 'tool',
    message:
      (typeof system.decision_reason === 'string' && system.decision_reason) ||
      (typeof system.message === 'string' && system.message) ||
      'Denied by policy',
  }
}

export function addSystem(
  state: BuildState,
  system: SystemEvent,
  index: number,
): void {
  switch (system.subtype) {
    case 'compact_boundary':
      return addSeam(state, system, index)
    case 'task_started':
      return startTask(state, system, index)
    case 'task_progress':
      return progressTask(state, system, index)
    case 'task_updated':
      return updateTask(state, system, index)
    case 'task_notification':
      return notifyTask(state, system, index)
    case 'permission_denied':
      return denyTool(state, system)
  }
}

/** A heartbeat of the tool call that runs the task. */
export function addToolProgress(
  state: BuildState,
  progress: ToolProgressEvent,
  index: number,
): void {
  const toolUseId = progress.parent_tool_use_id ?? null
  const task = toolUseId ? state.tasksByToolUse.get(toolUseId) : undefined
  if (!task) return
  const elapsed = numberValue(progress.elapsed_time_seconds)
  if (elapsed !== null) {
    task.heartbeatElapsed = Math.max(task.heartbeatElapsed ?? 0, elapsed)
  }
  task.lastSeenOrder = index
}
