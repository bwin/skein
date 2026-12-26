import { HOOK } from './classify'
import { measureRect } from './math'
import type { BandReport, MeasuredBand } from './types'

/** A data attribute that holds a count; absent or invalid stays null. */
function readLines(value: string | undefined): number | null {
  if (value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * The hand-backs of one transcript row: the row itself when it is one (a
 * subagent pane lists its report as a row), or every one inside it (a task
 * card carries its report in its own body). One selector, one measurement:
 * the pane and the main session differ only in where the element sits.
 * A closed report is only its head, and a hidden one has no box and is skipped.
 */
export function measureHandbacks(
  row: HTMLElement,
  origin: number,
  key: string,
): MeasuredBand[] {
  const found = row.matches(HOOK.handback)
    ? [row]
    : row.dataset.mmKind === 'task' || row.dataset.mmKind === 'rollup'
      ? Array.from(row.querySelectorAll<HTMLElement>(HOOK.handback))
      : []
  return found.flatMap((element, index) => {
    const { top, height } = measureRect(element, origin)
    if (height < 0.5) return []
    const report: BandReport = {
      lines: readLines(element.dataset.mmLines),
      excerpt: element.dataset.mmExcerpt ?? '',
    }
    return {
      key: `${key}-h-${index}`,
      tone: 'hand-back',
      status: null,
      label: element.dataset.mmLabel || 'hand-back',
      count: 1,
      top,
      height,
      container: null,
      report,
    }
  })
}
