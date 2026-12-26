// Stage: assistant and user messages become transcript entries.
import type {
  AssistantEvent,
  ContentBlock,
  TextContentBlock,
  ThinkingContentBlock,
  ToolResultBlock,
  ToolUseContentBlock,
  UserEvent,
} from '../types'
import { promptKeyOf } from '../../shared/history-key.mjs'
import {
  attachmentFromBlock,
  attachmentFromNote,
  isAttachmentNoteText,
  normalizeAttachmentMeta,
  type TranscriptAttachment,
} from '../transcript-attachments'
import {
  ensureBranch,
  repeatsTaskPrompt,
  targetFor,
  type BuildState,
} from './build-state'
import { contentBlocks, toolResultView } from './tool-result'
import type { Entry, TextEntry, ToolEntry } from './types'
import { toRecord } from './values'

function isAgentTool(name: string): boolean {
  return name === 'Task' || name === 'Agent'
}

function addToolUse(
  state: BuildState,
  target: Entry[],
  toolUse: ToolUseContentBlock,
  parentToolUseId: string | null,
  order: number,
): void {
  const toolUseId = typeof toolUse.id === 'string' ? toolUse.id : ''
  const name = typeof toolUse.name === 'string' ? toolUse.name : ''
  if (!toolUseId || !name) return
  const input = toRecord(toolUse.input) ?? {}
  const task = isAgentTool(name)
  const entry: ToolEntry = {
    kind: task ? 'task' : 'tool',
    key: `${task ? 'task' : 'tool'}-${toolUseId}`,
    toolUseId,
    name,
    input,
    parentToolUseId,
    order,
  }
  target.push(entry)
  state.entryByToolUse.set(toolUseId, entry)
  if (task) ensureBranch(state, toolUseId)
}

export function addAssistant(
  state: BuildState,
  assistant: AssistantEvent,
  index: number,
): void {
  const parentToolUseId = assistant.parent_tool_use_id ?? null
  const target = targetFor(state, parentToolUseId)
  const messageId = assistant.message?.id ?? null
  const blocks = contentBlocks(assistant.message)

  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex]
    if (!block || typeof block !== 'object') continue

    if (block.type === 'thinking') {
      const thinking = (block as ThinkingContentBlock).thinking
      if (typeof thinking !== 'string' || !thinking.trim()) continue
      target.push({
        kind: 'thinking',
        key: `thinking-${index}-${blockIndex}`,
        text: thinking,
        parentToolUseId,
        order: index,
        messageId,
      })
    } else if (block.type === 'text') {
      const text = (block as TextContentBlock).text
      if (typeof text !== 'string' || !text.trim()) continue
      if (repeatsTaskPrompt(state, parentToolUseId, target, text)) continue
      target.push({
        kind: 'text',
        key: `text-${index}-${blockIndex}`,
        role: 'assistant',
        text,
        parentToolUseId,
        order: index,
        messageId,
      })
    } else if (block.type === 'tool_use') {
      addToolUse(
        state,
        target,
        block as ToolUseContentBlock,
        parentToolUseId,
        index,
      )
    }
  }
}

/** Put a tool result on the call it answers, and on the task it launched. */
function joinToolResult(
  state: BuildState,
  user: UserEvent,
  block: ToolResultBlock,
  index: number,
): void {
  const toolUseId =
    typeof block.tool_use_id === 'string' ? block.tool_use_id : ''
  const entry = toolUseId ? state.entryByToolUse.get(toolUseId) : undefined
  if (!entry) return

  // `tool_use_result` is the SDK field that also carries the async status.
  // The CLI's own JSONL entry writes its summary as `toolUseResult`; that one
  // is read for result images only so the existing async handling does not
  // change.
  const view = toolResultView(block, user.tool_use_result, user.toolUseResult)
  entry.result = view

  if (entry.kind !== 'task') return
  const task = state.tasksByToolUse.get(toolUseId)
  if (!task) return
  task.resultText = view.text
  task.lastSeenOrder = index
  if (view.asyncLaunched) {
    task.asyncLaunched = true
    task.isBackgrounded = true
  }
}

interface PromptParts {
  text: string
  /** Index of the first block with prompt text; -1 without one. */
  firstTextBlock: number
  attachments: TranscriptAttachment[]
  hasToolResult: boolean
}

/** Read a user message's blocks; tool results join their calls on the way. */
function readUserBlocks(
  state: BuildState,
  user: UserEvent,
  blocks: ContentBlock[],
  index: number,
): PromptParts {
  const prefix =
    typeof user.uuid === 'string' && user.uuid ? user.uuid : `user-${index}`
  const fromMeta = normalizeAttachmentMeta(
    user.skein_attachments,
    `${prefix}-attachment`,
  )
  // The loader normally strips notes and blocks into `skein_attachments`.
  // Reading them here is for fixtures and events that bypass the loader.
  const readInline = fromMeta.length === 0
  const inline: TranscriptAttachment[] = []
  const textParts: string[] = []
  let firstTextBlock = -1
  let hasToolResult = false
  const ordinals = { image: 0, document: 0 }

  for (let blockIndex = 0; blockIndex < blocks.length; blockIndex += 1) {
    const block = blocks[blockIndex]
    if (!block || typeof block !== 'object') continue

    if (block.type === 'text') {
      const text = (block as TextContentBlock).text
      if (typeof text !== 'string' || !text.trim()) continue
      if (isAttachmentNoteText(text)) {
        const note = readInline
          ? attachmentFromNote(text, `${prefix}-${blockIndex}`)
          : null
        if (note) inline.push(note)
        continue
      }
      if (firstTextBlock < 0) firstTextBlock = blockIndex
      textParts.push(text)
    } else if (block.type === 'tool_result') {
      hasToolResult = true
      joinToolResult(state, user, block as ToolResultBlock, index)
    } else if (
      readInline &&
      (block.type === 'image' || block.type === 'document')
    ) {
      const attachment = attachmentFromBlock(
        block,
        `${prefix}-${blockIndex}`,
        ordinals[block.type],
      )
      ordinals[block.type] += 1
      if (attachment) inline.push(attachment)
    }
  }

  return {
    text: textParts.join('\n'),
    firstTextBlock,
    attachments: readInline ? inline : fromMeta,
    hasToolResult,
  }
}

function queueStateOf(user: UserEvent): TextEntry['queueState'] {
  const value = (user as { skein_queue_state?: unknown }).skein_queue_state
  return value === 'queued' || value === 'sending' || value === 'failed'
    ? value
    : null
}

/**
 * Defensive: a separate attachment-only frame that the loader did not merge,
 * immediately after its prompt and of the same prompt (`promptKeyOf`: the
 * same `promptId`, or none on both), joins that prompt entry. A prompt of this
 * app's own echo never joins another.
 */
function joinPreviousPrompt(
  target: Entry[],
  attachments: TranscriptAttachment[],
  index: number,
  joinKey: string | null,
): boolean {
  const previous = target[target.length - 1]
  if (
    !previous ||
    previous.kind !== 'text' ||
    previous.role !== 'user' ||
    previous.order !== index - 1 ||
    previous.queueState ||
    (previous.joinKey ?? null) !== joinKey
  ) {
    return false
  }
  previous.attachments = [...(previous.attachments ?? []), ...attachments]
  return true
}

export function addUser(
  state: BuildState,
  user: UserEvent,
  index: number,
): void {
  const parentToolUseId = user.parent_tool_use_id ?? null
  const target = targetFor(state, parentToolUseId)
  const { text, firstTextBlock, attachments, hasToolResult } = readUserBlocks(
    state,
    user,
    contentBlocks(user.message),
    index,
  )
  if (!text && (attachments.length === 0 || hasToolResult)) return

  if (
    text &&
    attachments.length === 0 &&
    repeatsTaskPrompt(state, parentToolUseId, target, text)
  ) {
    return
  }
  const queueState = queueStateOf(user)
  const joinKey = promptKeyOf(user)
  // A waiting row is its own entry; only a frame that was really sent joins.
  if (!text && !queueState && joinPreviousPrompt(target, attachments, index, joinKey)) {
    return
  }
  const queuePaused =
    queueState === 'queued' &&
    (user as { skein_queue_paused?: unknown }).skein_queue_paused === true
  target.push({
    kind: 'text',
    key: `text-${index}-${firstTextBlock >= 0 ? firstTextBlock : 0}`,
    role: 'user',
    text,
    parentToolUseId,
    order: index,
    messageId: user.message?.id ?? null,
    queueState,
    ...(queuePaused ? { queuePaused: true } : {}),
    ...(joinKey ? { joinKey } : {}),
    ...(attachments.length > 0 ? { attachments } : {}),
  })
}
