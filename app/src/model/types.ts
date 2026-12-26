// What a transcript is once it is read: entries, branches, tasks and totals.
import type { TaskStatus } from '../model'
import type { TaskUsage } from '../types'
import type { TranscriptAttachment } from '../transcript-attachments'

export type { TaskStatus }

export interface TaskInfo {
  taskId: string
  toolUseId: string
  description: string
  subagentType: string
  spawnDepth: number
  isBackgrounded: boolean
  taskType: string
  prompt: string
  parentTaskId: string | null
  progressDescription: string
  lastToolName: string
  liveUsage: TaskUsage | null
  finalUsage: TaskUsage | null
  updatedStatus: string | null
  notificationStatus: string | null
  summary: string | null
  summaryIsReport: boolean
  endTime: number | null
  heartbeatElapsed: number | null
  asyncLaunched: boolean
  resultText: string
  lastSeenOrder: number
  /** Stable spawn position; progress/notifications never move a rail row. */
  spawnOrder: number
  /** Last model id seen on a branch assistant message, if any. */
  model: string | null
  /** `perTurnEffort` (or `effort`) from the child JSONL, if any. */
  effort: string | null
  /** Task-scoped cost from a sidechain result or task usage, never derived. */
  costUsd: number | null
  /** Branch-thread context: real prompt tokens and a known model window. */
  context: ContextMeter
}

export interface ToolResultView {
  text: string
  /** Raster images the tool returned, in transcript order. */
  images: TranscriptAttachment[]
  isError: boolean
  status: string | null
  asyncLaunched: boolean
}

export interface TextEntry {
  kind: 'text'
  key: string
  role: 'assistant' | 'user'
  text: string
  parentToolUseId: string | null
  order: number
  messageId: string | null
  /** Set only on an optimistic prompt that is still held in the app queue. */
  queueState?: 'queued' | 'sending' | 'failed' | null
  /** The queued prompt is held in the app's paused group; never auto-sends. */
  queuePaused?: boolean
  /** User turns only: which prompt the line belongs to (`promptKeyOf`); absent when it has no id. */
  joinKey?: string
  /** User turns only: inline images/documents and generic-file notes. */
  attachments?: TranscriptAttachment[]
}

export interface ToolEntry {
  kind: 'tool' | 'task'
  key: string
  toolUseId: string
  name: string
  input: Record<string, unknown>
  parentToolUseId: string | null
  order: number
  result?: ToolResultView
}

/**
 * One assistant thinking block with real text. The JSONL frequently carries an
 * empty thinking block next to a non-empty one (and signature-only blocks);
 * `buildModel` keeps only text that has content, so a thought row always has a
 * body. The rest mirrors the fields a tool or text entry carries, which lets
 * the turn walk, footer key and render-time grouping treat it as one step in
 * the same assistant turn.
 */
export interface ThinkingEntry {
  kind: 'thinking'
  key: string
  text: string
  parentToolUseId: string | null
  order: number
  messageId: string | null
}

/** Real numbers from a `system/compact_boundary`; absent fields stay null. */
export interface CompactionMetadata {
  trigger: string | null
  preTokens: number | null
  postTokens: number | null
  cumulativeDroppedTokens: number | null
  durationMs: number | null
  precomputed: boolean | null
}

/**
 * The durable boundary between two context windows. It is transcript content,
 * but it is not a prompt, an assistant reply, a tool row or a turn: turn
 * stamping and footers skip it, and the minimap reads it only as a fold.
 */
export interface CompactionSeamEntry {
  kind: 'seam'
  key: string
  order: number
  metadata: CompactionMetadata
}

export type Entry =
  | TextEntry
  | ToolEntry
  | ThinkingEntry
  | CompactionSeamEntry

export interface Branch {
  toolUseId: string
  entries: Entry[]
}

export interface DenialInfo {
  toolName: string
  message: string
}

export interface ContextMeter {
  /** Prompt tokens of the most recent main-thread API request. */
  used: number | null
  /** Model context window, available after the first result. */
  window: number | null
  /** `used / window * 100`, clamped to 0-100 for display. */
  percent: number | null
  /** Full model id that supplied the window, when known. */
  model: string | null
}

export interface ReplayModel {
  entries: Entry[]
  branches: Record<string, Branch>
  tasks: Record<string, TaskInfo>
  tasksByToolUseId: Record<string, TaskInfo>
  denials: Record<string, DenialInfo>
  context: ContextMeter
  eventCounts: Record<string, number>
  eventCount: number
}

export const EMPTY_CONTEXT: ContextMeter = {
  used: null,
  window: null,
  percent: null,
  model: null,
}

export const EMPTY_MODEL: ReplayModel = {
  entries: [],
  branches: {},
  tasks: {},
  tasksByToolUseId: {},
  denials: {},
  context: EMPTY_CONTEXT,
  eventCounts: {},
  eventCount: 0,
}
