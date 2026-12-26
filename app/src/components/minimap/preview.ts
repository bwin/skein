import { normalizeWhitespace } from '../../format'
import { HOOK } from './classify'
import type { MeasuredMessage, MessageRole, MinimapMetrics } from './types'

const PROMPT_MAX = 80
const REPORT_MAX = 200
const SUMMARY_LABELS = 6

/** The hover card of a hand-back band, in place of its half-turn's card. */
export interface PreviewReport {
  /** The measured band it belongs to. */
  bandKey: string
  /** `hand-back` or `background report`. */
  label: string
  /** `null` when the transcript did not say. */
  lines: number | null
}

export interface MinimapPreview {
  index: number
  /** Set when the pointer is on a hand-back band rather than on the half-turn. */
  report: PreviewReport | null
  role: MessageRole
  turn: number
  total: number
  opening: string
  closing: string
  showEllipsis: boolean
  hasText: boolean
  summary: string
  tools: number
  thoughts: number
  attachments: number
}

/** Cut at a word near `max`, so a prompt does not end inside a word. */
function cutHead(value: string, max: number): string {
  if (value.length <= max) return value
  let slice = value.slice(0, max)
  const space = slice.lastIndexOf(' ')
  if (space >= Math.floor(max * 0.6)) slice = slice.slice(0, space)
  return `${slice.replace(/\s+$/, '')}…`
}

/** Rendered paragraphs, falling back to the whole text body for non-<p> md. */
function previewParagraphs(element: HTMLElement): string[] {
  const body = element.querySelector<HTMLElement>(HOOK.text)
  if (!body) return []
  const paragraphs = Array.from(body.querySelectorAll<HTMLElement>('p'))
    .map((node) => normalizeWhitespace(node.textContent ?? ''))
    .filter(Boolean)
  if (paragraphs.length > 0) return paragraphs
  const fallback = normalizeWhitespace(body.textContent ?? '')
  return fallback ? [fallback] : []
}

function bandCounts({ bands }: MeasuredMessage) {
  const attached = bands.filter(
    (band) => band.tone === 'image' || band.tone === 'document',
  )
  const thoughts = bands.filter((band) => band.tone === 'thinking').length
  const reports = bands.filter((band) => band.tone === 'hand-back').length
  return {
    tools: bands.length - attached.length - thoughts - reports,
    thoughts,
    attachments: attached.reduce((total, band) => total + band.count, 0),
  }
}

/**
 * The hover card of one half-turn. It aggregates every text entry, not just the
 * opening one, so a multi-text assistant turn previews its first and last prose.
 */
export function readPreview(
  index: number,
  { messages, turnTotal }: MinimapMetrics,
  bandKey: string | null = null,
): MinimapPreview | null {
  const message = messages[index]
  if (!message) return null
  const band = bandKey
    ? message.bands.find((item) => item.key === bandKey && item.report)
    : undefined

  const { role, turn } = message
  const counts = bandCounts(message)
  const paragraphs = message.texts.flatMap(previewParagraphs)
  const first = paragraphs[0]
  const noPrompt =
    counts.attachments > 0 ? 'attachments only' : 'no prompt text'
  const opening =
    role === 'user' ? cutHead(first ?? noPrompt, PROMPT_MAX) : first ?? ''
  const closing =
    role === 'assistant' && paragraphs.length > 1
      ? paragraphs[paragraphs.length - 1]
      : ''
  const labels = Array.from(
    new Set(
      message.bands
        .filter((item) => item.tone !== 'hand-back')
        .map((item) => item.label),
    ),
  )

  if (band?.report) {
    return {
      index,
      report: { bandKey: band.key, label: band.label, lines: band.report.lines },
      role,
      turn,
      total: turnTotal,
      opening: cutHead(band.report.excerpt || '—', REPORT_MAX),
      closing: '',
      showEllipsis: false,
      hasText: true,
      summary: band.label,
      ...counts,
    }
  }

  return {
    index,
    report: null,
    role,
    turn,
    total: turnTotal,
    opening,
    closing,
    showEllipsis: closing !== '' && closing !== opening,
    hasText: paragraphs.length > 0,
    summary:
      labels.length > 0
        ? labels.slice(0, SUMMARY_LABELS).join(' · ')
        : 'no tool activity',
    ...counts,
  }
}
