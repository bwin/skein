// The transcript is the only source of block identity. It says what a row is
// with `data-mm-*` and `data-block*` attributes; the minimap reads those and
// never a transcript class name.
import { taskWord, type TaskWord } from '../../status'
import { classifyTool } from '../../tool-kinds'
import type { BandTone, BlockStatus, MessageRole } from './types'

/** The elements the minimap looks for in the transcript. */
export const HOOK = {
  transcript: '[data-mm-part="transcript"]',
  turnBody: '[data-mm-part="turn-body"]',
  text: '[data-mm-part="text"]',
  ellipsis: '[data-mm-part="ellipsis"]',
  taskBody: '[data-mm-part="task-body"]',
  /** Boxes inside a tool group that can change height on their own. */
  groupBoxes:
    '[data-mm-kind="tool-group"], [data-mm-part="group-body"], [data-mm-part="group-pinned-head"]',
  attachment: '[data-mm-part="attachment"]',
  /** The report a subagent hands back: a row of a branch, or inside a task card. */
  handback: '[data-mm-kind="handback"]',
} as const

/** The first direct child that matches. Nested lists repeat the same hooks. */
export function childMatching(
  parent: Element,
  selector: string,
): HTMLElement | undefined {
  return Array.from(parent.children).find(
    (node): node is HTMLElement =>
      node instanceof HTMLElement && node.matches(selector),
  )
}

/** Short type words for the inline labels of the wide rail. */
export const TYPE_WORD: Record<BandTone, string> = {
  shell: 'shell',
  file: 'file',
  search: 'search',
  agent: 'agent',
  web: 'web',
  other: 'other',
  image: 'image',
  document: 'doc',
  thinking: 'think',
  'hand-back': 'hand-back',
}

/** The status word of a band: the app's vocabulary, see `status.ts`. */
export function bandStatusWord(status: BlockStatus): TaskWord {
  return taskWord(status === 'async' ? 'async-launched' : status)
}

export function readStatus(element: HTMLElement): BlockStatus {
  const value = element.dataset.mmStatus
  return value === 'running' ||
    value === 'failed' ||
    value === 'queued' ||
    value === 'async'
    ? value
    : 'completed'
}

export interface MessageInfo {
  role: MessageRole
}

export interface BandInfo {
  role: null
  tone: BandTone
  status: BlockStatus | null
  label: string
}

/**
 * What a transcript row is on the map: part of a message, a band, or neither
 * (hand-back and turn footer, which only extend their half-turn).
 */
export function readEntryInfo(element: HTMLElement): MessageInfo | BandInfo | null {
  const { mmKind, mmRole, mmTool } = element.dataset
  switch (mmKind) {
    case 'text':
    case 'turn-head':
      return mmRole === 'user' || mmRole === 'assistant' ? { role: mmRole } : null
    case 'thinking':
      return { role: null, tone: 'thinking', status: null, label: 'thinking' }
    case 'tool':
      return mmTool
        ? {
            role: null,
            tone: classifyTool(mmTool),
            status: readStatus(element),
            label: mmTool,
          }
        : null
    case 'task':
    case 'rollup':
      return {
        role: null,
        tone: 'agent',
        status: readStatus(element),
        label: mmKind,
      }
    default:
      return null
  }
}
