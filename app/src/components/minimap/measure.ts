// Reads the rendered transcript into the minimap's metrics. No React, no state.
import { HOOK, readEntryInfo } from './classify'
import { measureAssistantLines } from './measure-lines'
import { measureAttachments } from './measure-attachments'
import { measureGroup } from './measure-group'
import { measureHandbacks } from './measure-handback'
import { measureRect } from './math'
import type {
  MeasuredBand,
  MeasuredFold,
  MeasuredMessage,
  MinimapMetrics,
} from './types'

/** The transcript's top-level entry list, if it is rendered. */
export function findEntryList(transcript: Element | null): HTMLElement | null {
  const list = transcript?.firstElementChild
  return list instanceof HTMLElement && list.dataset.mmPart === 'list'
    ? list
    : null
}

/**
 * The rows of the list in document order. The assistant half-turn body is
 * display:contents and has no box, so its children stand in for it. A collapsed
 * body is hidden and skipped; its header still opens the half-turn block.
 */
function listRows(list: HTMLElement): HTMLElement[] {
  return Array.from(list.children).flatMap((child) => {
    if (!(child instanceof HTMLElement)) return []
    if (child.dataset.mmPart !== 'turn-body') return child
    if (child.hasAttribute('hidden')) return []
    return Array.from(child.children).filter(
      (inner): inner is HTMLElement => inner instanceof HTMLElement,
    )
  })
}

/** Parse a real numeric data attribute; absent or invalid values stay null. */
function numberAttribute(value: string | undefined): number | null {
  if (value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Only durable seams draw a boundary. The optimistic requested / working seam
 * has no real postTokens.
 */
function measureFolds(rows: HTMLElement[], origin: number): MeasuredFold[] {
  return rows
    .filter((row) => row.dataset.compactionSeam === 'done')
    .map((row, index) => {
      const trigger = row.dataset.compactionTrigger
      return {
        key: `fold-${index}`,
        top: measureRect(row, origin).top,
        preTokens: numberAttribute(row.dataset.compactionPre),
        postTokens: numberAttribute(row.dataset.compactionPost),
        trigger: !trigger || trigger === '—' ? null : trigger,
        durationMs: numberAttribute(row.dataset.compactionDuration),
      }
    })
}

function addBands(block: MeasuredMessage, bands: MeasuredBand[]): void {
  for (const band of bands) {
    block.bands.push(band)
    block.bottom = Math.max(block.bottom, band.top + band.height)
  }
}

function measureMessages(
  rows: HTMLElement[],
  origin: number,
): { messages: MeasuredMessage[]; fullTurns: number } {
  const messages: MeasuredMessage[] = []
  let fullTurns = 0
  // The open assistant half-turn. A prompt closes it; the next assistant
  // artifact starts a fresh block, whatever its kind, so no row is dropped.
  let current: MeasuredMessage | null = null

  rows.forEach((row, index) => {
    const kind = row.dataset.mmKind
    // A compaction seam is an annotation over the transcript. It never closes
    // or opens a block, so the assistant half-turn continues across it.
    if (kind === 'seam') return

    const key = `m-${index}`
    const { top, height } = measureRect(row, origin)
    const info = readEntryInfo(row)

    if (info?.role === 'user') {
      fullTurns += 1
      const message: MeasuredMessage = {
        key,
        role: 'user',
        turn: fullTurns,
        element: row,
        texts: [row],
        lines: [],
        top,
        bottom: top + height,
        bands: [],
      }
      addBands(message, measureAttachments(row, origin, key))
      messages.push(message)
      current = null
      return
    }

    if (!current) {
      current = {
        key,
        role: 'assistant',
        turn: Math.max(1, fullTurns),
        element: row,
        texts: [],
        lines: [],
        top,
        bottom: top,
        bands: [],
      }
      messages.push(current)
    }
    current.bottom = Math.max(current.bottom, top + height)

    if (kind === 'tool-group') {
      addBands(current, measureGroup(row, origin, key))
    } else if (info?.role === 'assistant') {
      current.texts.push(row)
      current.lines.push(...measureAssistantLines(row, origin, current.top))
    } else if (info?.role === null) {
      addBands(current, [
        {
          key: `${key}-band`,
          tone: info.tone,
          status: info.status,
          label: info.label,
          count: 1,
          top,
          height,
          container: null,
          report: null,
        },
      ])
    }
    addBands(current, measureHandbacks(row, origin, key))
  })

  return { messages, fullTurns }
}

export function readMetrics(
  scroller: HTMLElement,
  track: HTMLElement | null,
  surface: HTMLElement | null,
): MinimapMetrics {
  const list = findEntryList(scroller.querySelector(HOOK.transcript))
  const rows = list ? listRows(list) : []
  const origin = scroller.getBoundingClientRect().top - scroller.scrollTop
  const { messages, fullTurns } = measureMessages(rows, origin)

  return {
    content: scroller.scrollHeight,
    viewport: scroller.clientHeight,
    track: track?.clientHeight ?? 0,
    surfaceWidth: surface?.getBoundingClientRect().width ?? 0,
    messages,
    turnTotal: messages.length > 0 ? Math.max(1, fullTurns) : 0,
    folds: measureFolds(rows, origin),
  }
}
