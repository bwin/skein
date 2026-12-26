// Entry-level builders, for specimens that show one transcript row or a hand-
// built order `buildModel` would not produce from a short stream.
import {
  EMPTY_CONTEXT,
  type Entry,
  type ReplayModel,
  type TextEntry,
  type ThinkingEntry,
  type ToolEntry,
  type ToolResultView,
} from '../model'

export function textEntry(input: {
  key: string
  role: TextEntry['role']
  text: string
  order?: number
  messageId?: string
}): TextEntry {
  return {
    kind: 'text',
    key: input.key,
    role: input.role,
    text: input.text,
    parentToolUseId: null,
    order: input.order ?? 0,
    messageId: input.messageId ?? null,
  }
}

export function toolResultView(text: string, isError = false): ToolResultView {
  return {
    text,
    images: [],
    isError,
    status: isError ? 'error' : 'ok',
    asyncLaunched: false,
  }
}

/** Builders that number their entries in call order. */
export function entryBuilders() {
  let order = 0

  const thinking = (text: string): ThinkingEntry => {
    order += 1
    return {
      kind: 'thinking',
      key: `think-${order}`,
      text,
      parentToolUseId: null,
      order,
      messageId: `msg-think-${order}`,
    }
  }

  const tool = (
    name: string,
    input: Record<string, unknown>,
    result: ToolResultView,
  ): ToolEntry => {
    order += 1
    return {
      kind: 'tool',
      key: `tool-${order}`,
      toolUseId: `toolu-think-${order}`,
      name,
      input,
      parentToolUseId: null,
      order,
      result,
    }
  }

  const prose = (role: TextEntry['role'], text: string): TextEntry => {
    order += 1
    return textEntry({
      key: `text-${order}`,
      role,
      text,
      order,
      messageId: `msg-${order}`,
    })
  }

  return { thinking, tool, prose }
}

/** A model that holds exactly these entries. */
export function modelOf(
  entries: Entry[],
  denials: ReplayModel['denials'] = {},
): ReplayModel {
  return {
    entries,
    branches: {},
    tasks: {},
    tasksByToolUseId: {},
    denials,
    context: EMPTY_CONTEXT,
    eventCounts: {},
    eventCount: entries.length,
  }
}
