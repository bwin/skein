// Places the measured blocks on the map: every value is in map px.
import { gapMaskUrl } from './gap-mask'
import { clamp } from './math'
import type {
  BandTone,
  BlockStatus,
  MeasuredBand,
  MeasuredMessage,
  MessageRole,
} from './types'

/**
 * Minimum rendered band height. A sub-pixel band keeps its measured top and
 * grows to this floor; it is never moved to a stack position.
 */
const BAND_MIN = 1

/** Minimum rendered height of a hand-back band. */
const HANDBACK_MIN = 2

/** A shorter half-turn still paints this much. */
const BLOCK_MIN = 2

/** Share of the surface width, as in session-minimap.css. */
const BLOCK_WIDTH: Record<MessageRole, number> = { user: 0.76, assistant: 0.92 }

/** Space between the block edge and its ticks, or a band outside a container. */
const INSET = 3
/** Inset of a band inside a dotted container. */
const CONTAINER_INSET = 7
/** Width of the status edge, after which the gap mask cuts its hole. */
const EDGE_WIDTH = 2

export interface BandRect {
  key: string
  tone: BandTone
  status: BlockStatus | null
  top: number
  height: number
  container: string | null
}

export interface LayoutLine {
  key: string
  top: number
  left: number
  width: number
}

interface LayoutContainer {
  key: string
  top: number
  height: number
}

export interface LayoutBlock {
  key: string
  role: MessageRole
  top: number
  height: number
  bands: BandRect[]
  lines: LayoutLine[]
  containers: LayoutContainer[]
  /** CSS mask URL cutting a 1px gap after every status edge. */
  gapMask: string | null
}

/**
 * Thinking has no result status and a hand-back is a report, not a call: the
 * two tones without a status edge.
 */
export function hasEdge(tone: BandTone): boolean {
  return tone !== 'thinking' && tone !== 'hand-back'
}

/** A hand-back is a thin row when closed; it keeps a 2px floor. */
function bandFloor(tone: BandTone): number {
  return tone === 'hand-back' ? HANDBACK_MIN : BAND_MIN
}

export function blockHeight(message: MeasuredMessage, scale: number): number {
  return Math.max(BLOCK_MIN, (message.bottom - message.top) * scale)
}

/**
 * Place each band at its measured position inside the half-turn:
 * `top = (band.top - block.top) * scale`, `height = band.height * scale`.
 * Horizontal inset stays in CSS. A sub-pixel band grows to BAND_MIN at its
 * measured top; a band within BAND_MIN of the block bottom is clamped inside
 * the block so clipping never loses it. Bands are never stacked or re-laid out.
 */
/** One band's box inside its block, in map px: the one rule for drawing and hit tests. */
export function layoutBand(
  message: MeasuredMessage,
  band: MeasuredBand,
  scale: number,
): BandRect {
  const height = blockHeight(message, scale)
  const floor = bandFloor(band.tone)
  const measuredTop = (band.top - message.top) * scale
  const top = clamp(measuredTop, 0, Math.max(0, height - floor))
  return {
    key: band.key,
    tone: band.tone,
    status: band.status,
    top,
    height: clamp(band.height * scale, floor, Math.max(floor, height - top)),
    container: band.container,
  }
}

function layoutBands(message: MeasuredMessage, scale: number): BandRect[] {
  return message.bands.map((band) => layoutBand(message, band, scale))
}

/**
 * Text stays one half-turn block. The 1px ticks merely mark its rendered prose
 * lines inside the block; they are not bands.
 */
function layoutLines(
  message: MeasuredMessage,
  scale: number,
  width: number,
): LayoutLine[] {
  const maxTop = Math.max(0, blockHeight(message, scale) - 1)
  const tickWidth = Math.max(1, width - INSET * 2)
  return message.lines.map((line, index) => {
    const left = INSET + line.leftFraction * tickWidth
    return {
      key: `${message.key}-tick-${index}`,
      top: clamp(line.top * scale, 0, maxTop),
      left,
      width: clamp(
        line.widthFraction * tickWidth,
        1,
        Math.max(1, width - left),
      ),
    }
  })
}

/** One dotted outline around each bulk group's call bands. */
function layoutContainers(bands: BandRect[]): LayoutContainer[] {
  const grouped = new Map<string, BandRect[]>()
  for (const band of bands) {
    if (band.container === null) continue
    const group = grouped.get(band.container)
    if (group) group.push(band)
    else grouped.set(band.container, [band])
  }
  return Array.from(grouped)
    .filter(([, group]) => group.length >= 2)
    .map(([key, group]) => {
      const first = Math.min(...group.map((band) => band.top))
      const last = Math.max(...group.map((band) => band.top + band.height))
      return { key, top: first - 2, height: Math.max(2, last - first + 4) }
    })
}

interface Span {
  top: number
  height: number
}

/** `span` without the parts that `cuts` cover, top to bottom. */
function cutSpans(span: Span, cuts: Span[]): Span[] {
  let rest = [span]
  for (const cut of cuts) {
    rest = rest.flatMap((part) => {
      const end = part.top + part.height
      const cutEnd = cut.top + cut.height
      if (cutEnd <= part.top || cut.top >= end) return [part]
      const pieces: Span[] = []
      if (cut.top > part.top) {
        pieces.push({ top: part.top, height: cut.top - part.top })
      }
      if (cutEnd < end) pieces.push({ top: cutEnd, height: end - cutEnd })
      return pieces
    })
  }
  return rest
}

export function layoutBlock(
  message: MeasuredMessage,
  scale: number,
  surfaceWidth: number,
  showBands: boolean,
): LayoutBlock {
  const height = blockHeight(message, scale)
  const width = Math.max(0, surfaceWidth * BLOCK_WIDTH[message.role])
  const bands = showBands ? layoutBands(message, scale) : []
  // A hand-back spans the block; the gap of the band under it stops at its top
  // and starts again at its bottom, so it never slices the report. The cut is
  // 1px wider each side: the report's own hairline covers it, and the mask's
  // crisp edges cannot round the hole into the report's first or last row.
  const reports = bands.filter((band) => band.tone === 'hand-back')
  const holes = bands
    .filter((band) => hasEdge(band.tone))
    .flatMap((band) =>
      cutSpans(
        { top: band.top, height: band.height },
        reports.map((report) => ({
          top: report.top - 1,
          height: report.height + 2,
        })),
      ).map((span) => ({
        x: (band.container ? CONTAINER_INSET : INSET) + EDGE_WIDTH,
        ...span,
      })),
    )
  return {
    key: message.key,
    role: message.role,
    top: message.top * scale,
    height,
    bands,
    lines: showBands ? layoutLines(message, scale, width) : [],
    containers: layoutContainers(bands),
    gapMask: holes.length > 0 ? gapMaskUrl(width, height, holes) : null,
  }
}

export interface MapCounts {
  bands: number
  ticks: number
  containerBands: number
  outlines: number
  gapEdges: number
}

/** What the map paints, for the rail's `data-minimap-*` attributes. */
export function countMap(
  messages: MeasuredMessage[],
  showBands: boolean,
): MapCounts {
  const shown = showBands ? messages : []
  const bands = shown.flatMap((message) => message.bands)
  const contained = bands.filter((band) => band.container !== null)
  return {
    bands: bands.length,
    ticks: shown.reduce((total, message) => total + message.lines.length, 0),
    containerBands: contained.length,
    outlines: new Set(contained.map((band) => band.container)).size,
    gapEdges: bands.filter((band) => hasEdge(band.tone)).length,
  }
}
