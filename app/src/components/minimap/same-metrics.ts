import { close } from './math'
import type {
  MeasuredBand,
  MeasuredFold,
  MeasuredLine,
  MeasuredMessage,
  MinimapMetrics,
} from './types'

function sameList<T>(a: T[], b: T[], same: (a: T, b: T) => boolean): boolean {
  return a.length === b.length && a.every((item, index) => same(item, b[index]))
}

/** A rendered prose line keeps its measured top and its 0..1 horizontal span. */
function sameLine(a: MeasuredLine, b: MeasuredLine): boolean {
  return (
    close(a.top, b.top) &&
    Math.abs(a.leftFraction - b.leftFraction) < 0.002 &&
    Math.abs(a.widthFraction - b.widthFraction) < 0.002
  )
}

function sameBand(a: MeasuredBand, b: MeasuredBand): boolean {
  return (
    a.key === b.key &&
    a.tone === b.tone &&
    a.status === b.status &&
    a.label === b.label &&
    a.count === b.count &&
    a.container === b.container &&
    a.report?.lines === b.report?.lines &&
    a.report?.excerpt === b.report?.excerpt &&
    close(a.top, b.top) &&
    close(a.height, b.height)
  )
}

function sameMessage(a: MeasuredMessage, b: MeasuredMessage): boolean {
  return (
    a.key === b.key &&
    a.role === b.role &&
    a.turn === b.turn &&
    a.element === b.element &&
    close(a.top, b.top) &&
    close(a.bottom, b.bottom) &&
    sameList(a.texts, b.texts, Object.is) &&
    sameList(a.lines, b.lines, sameLine) &&
    sameList(a.bands, b.bands, sameBand)
  )
}

function sameFold(a: MeasuredFold, b: MeasuredFold): boolean {
  return (
    a.key === b.key &&
    a.postTokens === b.postTokens &&
    a.preTokens === b.preTokens &&
    a.trigger === b.trigger &&
    a.durationMs === b.durationMs &&
    close(a.top, b.top)
  )
}

/** Whether a new measurement would draw the same map. */
export function sameMetrics(a: MinimapMetrics, b: MinimapMetrics): boolean {
  return (
    close(a.content, b.content) &&
    close(a.viewport, b.viewport) &&
    close(a.track, b.track) &&
    close(a.surfaceWidth, b.surfaceWidth) &&
    a.turnTotal === b.turnTotal &&
    sameList(a.messages, b.messages, sameMessage) &&
    sameList(a.folds, b.folds, sameFold)
  )
}
