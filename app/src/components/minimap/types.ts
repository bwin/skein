// What the minimap measures in the transcript. Every position is in content
// space: px from the top of the scroll container's content, before the map scale.
import type { ToolKind } from '../../tool-kinds'

export type BandTone =
  | ToolKind
  | 'image'
  | 'document'
  | 'thinking'
  | 'hand-back'
export type MessageRole = 'user' | 'assistant'

/** The values of the transcript's `data-mm-status`. */
export type BlockStatus = 'running' | 'completed' | 'failed' | 'queued' | 'async'

/** One rendered prose line of an assistant block, drawn as a 1px tick. */
export interface MeasuredLine {
  /** Content-space top relative to the message block top. */
  top: number
  /** 0..1 of the text element width. */
  leftFraction: number
  /** 0..1 of the text element width, at least 0.02. */
  widthFraction: number
}

/** What the hover card shows of a hand-back: read from its `data-mm-*` hooks. */
export interface BandReport {
  /** `null` when the transcript did not say; the card shows a dash. */
  lines: number | null
  /** The start of the report text, as plain prose. */
  excerpt: string
}

export interface MeasuredBand {
  key: string
  tone: BandTone
  status: BlockStatus | null
  /** Tool name, task/rollup label or attachment row label, for the preview. */
  label: string
  /** Number of source rows/calls represented by this band. Usually 1. */
  count: number
  top: number
  height: number
  /**
   * Stable bulk-tool group key. Set only on the visible call bands of a tool
   * group that contributes at least two visible call bands; everything else is
   * null.
   */
  container: string | null
  /** Only a hand-back band carries its report; every other band is null. */
  report: BandReport | null
}

/**
 * One block per half-turn. A user text entry opens a user block and carries its
 * attachment chips as bands. After that prompt, every assistant artifact until
 * the next user entry belongs to a single assistant block: assistant text,
 * thinking, task cards, tool rows, tool groups, rollups, hand-backs and turn
 * footers. Text is never split into bands: the parent fill is the half-turn
 * body, and one 1px tick per rendered prose line is drawn inside it.
 */
export interface MeasuredMessage {
  key: string
  role: MessageRole
  /** Full-turn number: user blocks increment it; assistant blocks share it. */
  turn: number
  /** The first artifact behind this half-turn block (text entry or band row). */
  element: HTMLElement
  /** Every text entry in the half-turn, in order, for the hover preview. */
  texts: HTMLElement[]
  /** Assistant prose line rects; always empty for user messages. */
  lines: MeasuredLine[]
  /** Top of the first artifact. */
  top: number
  /** Largest of the last artifact bottom and every child band bottom. */
  bottom: number
  bands: MeasuredBand[]
}

/**
 * A durable compaction boundary, measured from the transcript seam. It is an
 * annotation over the map, not a half-turn block: its presence never changes a
 * block's height, the rail width or the viewport overlay. A value the event did
 * not carry is null.
 */
export interface MeasuredFold {
  key: string
  /** Top of the seam that owns the boundary. */
  top: number
  preTokens: number | null
  postTokens: number | null
  trigger: string | null
  durationMs: number | null
}

export interface MinimapMetrics {
  content: number
  viewport: number
  track: number
  /** Rendered surface width, used for tick and gap-mask pixel geometry. */
  surfaceWidth: number
  messages: MeasuredMessage[]
  /** User-bounded full turns; at least 1 when any block exists. */
  turnTotal: number
  folds: MeasuredFold[]
}

export const EMPTY_METRICS: MinimapMetrics = {
  content: 0,
  viewport: 0,
  track: 0,
  surfaceWidth: 0,
  messages: [],
  turnTotal: 0,
  folds: [],
}
