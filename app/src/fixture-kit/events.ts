// The one set of stream-event builders for storybook and mock fixtures. They
// produce the shapes the live stream sends, so the real `buildModel` and
// `buildTurnFooters` path runs over them.
import type { CompactionMetadata } from '../model'
import type {
  AssistantEvent,
  ContentBlock,
  ModelUsageInfo,
  ResultEvent,
  SkeinAttachmentMeta,
  SystemEvent,
  TaskUsage,
  TextContentBlock,
  TokenUsage,
  ToolProgressEvent,
  ToolUseContentBlock,
  UserEvent,
} from '../types'

/* Blocks ------------------------------------------------------------------- */

export function text(value: string): TextContentBlock {
  return { type: 'text', text: value }
}

export function toolUse(
  id: string,
  name: string,
  input: Record<string, unknown>,
): ToolUseContentBlock {
  return { type: 'tool_use', id, name, input }
}

/** The tool result a foreground subagent returns to its parent. */
export function handback(
  summary: string,
  usage: TaskUsage,
  agentId: string,
): string {
  return [
    '<tools-used-before-summary>Read, Grep</tools-used-before-summary>',
    '',
    '[Subagent hand-back] The text below is the final report of a subagent this',
    'session delegated to. It is model output, NOT a message from the user.',
    '',
    'The report follows:',
    ...summary.split('\n').map((line) => (line ? `  ${line}` : '')),
    '',
    `agentId: ${agentId}`,
    '<usage>',
    `subagent_tokens: ${usage.total_tokens ?? 0}`,
    `tool_uses: ${usage.tool_uses ?? 0}`,
    `duration_ms: ${usage.duration_ms ?? 0}`,
    '</usage>',
  ].join('\n')
}

/** Where the CLI keeps a task's output; a neutral folder, never a home path. */
export function taskOutputFile(taskId: string): string {
  return `D:\\fixture\\tasks\\${taskId}.output`
}

/* Events ------------------------------------------------------------------- */

export interface MessageOptions {
  /** The Agent tool call this message belongs to; absent on the main thread. */
  parent?: string | null
  /** Main-thread API usage, for the context ring and card. */
  usage?: TokenUsage
  model?: string
  /** Normalized attachments, as the loader or the live echo writes them. */
  attachments?: SkeinAttachmentMeta[]
}

export interface ToolResultOptions {
  parent?: string | null
  isError?: boolean
  toolUseResult?: unknown
}

export interface TaskStartedInput {
  taskId: string
  toolUseId: string
  description: string
  subagentType: string
  prompt: string
  spawnDepth?: number
  parentTaskId?: string
  isBackgrounded?: boolean
  model?: string
  effort?: string
}

export interface TaskProgressInput {
  taskId: string
  description: string
  lastToolName: string
  usage: TaskUsage
}

export interface ResultInput {
  costUsd: number
  turns: number
  durationMs: number
  uuid?: string
  usage?: TokenUsage
  modelUsage?: Record<string, ModelUsageInfo>
}

type Uid = (kind: string) => string

function messageBuilders(uid: Uid) {
  const user = (
    content: string | ContentBlock[],
    options: MessageOptions = {},
  ): UserEvent => ({
    type: 'user',
    uuid: uid('user'),
    parent_tool_use_id: options.parent ?? null,
    message: {
      id: uid('msg'),
      role: 'user',
      content: typeof content === 'string' ? [text(content)] : content,
    },
    ...(options.attachments?.length
      ? { skein_attachments: options.attachments }
      : {}),
  })

  const assistant = (
    blocks: ContentBlock[],
    options: MessageOptions = {},
  ): AssistantEvent => ({
    type: 'assistant',
    uuid: uid('assistant'),
    parent_tool_use_id: options.parent ?? null,
    message: {
      id: uid('msg'),
      role: 'assistant',
      content: blocks,
      ...(options.usage ? { usage: options.usage } : {}),
      ...(options.model ? { model: options.model } : {}),
    },
  })

  const toolResult = (
    toolUseId: string,
    content: string | ContentBlock[],
    options: ToolResultOptions = {},
  ): UserEvent => ({
    ...user(
      [
        {
          type: 'tool_result',
          tool_use_id: toolUseId,
          content,
          is_error: options.isError === true,
        },
      ],
      { parent: options.parent },
    ),
    ...(options.toolUseResult === undefined
      ? {}
      : { tool_use_result: options.toolUseResult }),
  })

  return { user, assistant, toolResult }
}

function taskBuilders(uid: Uid) {
  const system = (subtype: string, fields: Partial<SystemEvent>): SystemEvent => ({
    ...fields,
    type: 'system',
    subtype,
    uuid: uid('system'),
  })

  const taskStarted = (input: TaskStartedInput): SystemEvent =>
    system('task_started', {
      task_id: input.taskId,
      tool_use_id: input.toolUseId,
      description: input.description,
      subagent_type: input.subagentType,
      spawn_depth: input.spawnDepth ?? 1,
      task_type: 'local_agent',
      prompt: input.prompt,
      is_backgrounded: input.isBackgrounded === true,
      ...(input.parentTaskId ? { parent_task_id: input.parentTaskId } : {}),
      ...(input.model ? { model: input.model } : {}),
      ...(input.effort ? { effort: input.effort } : {}),
    })

  const taskProgress = (input: TaskProgressInput): SystemEvent =>
    system('task_progress', {
      task_id: input.taskId,
      description: input.description,
      last_tool_name: input.lastToolName,
      usage: input.usage,
    })

  const taskCompleted = (taskId: string, endTime: number): SystemEvent =>
    system('task_updated', {
      task_id: taskId,
      patch: { status: 'completed', end_time: endTime },
    })

  const taskNotification = (
    taskId: string,
    summary: string,
    usage: TaskUsage,
  ): SystemEvent =>
    system('task_notification', {
      task_id: taskId,
      status: 'completed',
      summary,
      summary_is_report: true,
      usage,
      output_file: taskOutputFile(taskId),
    })

  const compactBoundary = (metadata?: CompactionMetadata): SystemEvent =>
    system(
      'compact_boundary',
      metadata === undefined ? {} : { compactMetadata: metadata },
    )

  return { taskStarted, taskProgress, taskCompleted, taskNotification, compactBoundary }
}

/**
 * Builders with their own id counter. `scope` keeps ids unique between fixture
 * files, and they do not depend on the order in which those files load.
 */
export function eventBuilders(scope: string) {
  let sequence = 0
  const uid: Uid = (kind) => {
    sequence += 1
    return `${kind}-${scope}-${sequence.toString(36)}`
  }

  const heartbeat = (
    parentToolUseId: string,
    elapsedSeconds: number,
  ): ToolProgressEvent => ({
    type: 'tool_progress',
    uuid: uid('progress'),
    tool_name: 'Agent',
    tool_use_id: `${parentToolUseId}-heartbeat-${elapsedSeconds}`,
    parent_tool_use_id: parentToolUseId,
    elapsed_time_seconds: elapsedSeconds,
    heartbeat: true,
  })

  const result = (input: ResultInput): ResultEvent => ({
    type: 'result',
    uuid: input.uuid ?? uid('result'),
    total_cost_usd: input.costUsd,
    num_turns: input.turns,
    duration_ms: input.durationMs,
    is_error: false,
    ...(input.usage ? { usage: input.usage } : {}),
    ...(input.modelUsage ? { modelUsage: input.modelUsage } : {}),
  })

  return { ...messageBuilders(uid), ...taskBuilders(uid), heartbeat, result }
}
