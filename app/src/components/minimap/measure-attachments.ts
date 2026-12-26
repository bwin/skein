import { HOOK } from './classify'
import { close, measureRect } from './math'
import type { BandTone, MeasuredBand } from './types'

/** Chips that share a visual row share one vertical slot, and one band. */
interface AttachmentRow {
  top: number
  bottom: number
  kinds: BandTone[]
}

/**
 * One label for a merged attachment row. A single chip keeps its kind word; a
 * mixed row names both kinds instead of claiming the first chip's kind.
 */
function rowLabel(kinds: BandTone[]): string {
  const unique = Array.from(new Set(kinds))
  if (unique.length > 1) return unique.join(' + ')
  return kinds.length === 1 ? unique[0] : `${kinds.length} ${unique[0]}s`
}

function attachmentRows(message: HTMLElement, origin: number): AttachmentRow[] {
  const rows: AttachmentRow[] = []
  message.querySelectorAll<HTMLElement>(HOOK.attachment).forEach((chip) => {
    const { top, height } = measureRect(chip, origin)
    if (height < 0.5) return
    const kind: BandTone =
      chip.dataset.attachmentKind === 'image' ? 'image' : 'document'
    const bottom = top + height
    const row = rows.find(
      (candidate) =>
        close(top, candidate.top) ||
        (top < candidate.bottom && bottom > candidate.top),
    )
    if (!row) {
      rows.push({ top, bottom, kinds: [kind] })
      return
    }
    row.top = Math.min(row.top, top)
    row.bottom = Math.max(row.bottom, bottom)
    row.kinds.push(kind)
  })
  return rows
}

/** The attachment bands of a user message, one per visual row of chips. */
export function measureAttachments(
  message: HTMLElement,
  origin: number,
  messageKey: string,
): MeasuredBand[] {
  return attachmentRows(message, origin).map((row, index) => ({
    key: `${messageKey}-a-${index}`,
    // Stable row order: the first chip owns the tone and the wide-rail type
    // word. Mixed rows are named by both kinds in the preview.
    tone: row.kinds[0],
    status: null,
    label: rowLabel(row.kinds),
    count: row.kinds.length,
    top: row.top,
    height: row.bottom - row.top,
    container: null,
    report: null,
  }))
}
