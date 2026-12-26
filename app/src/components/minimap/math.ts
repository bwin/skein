export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** Two measured px values that count as the same position. */
export function close(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.5
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function roundHalf(value: number): number {
  return Math.round(value * 2) / 2
}

export interface MeasuredRect {
  top: number
  height: number
}

/** The element's box relative to `origin`, rounded to half a pixel. */
export function measureRect(element: Element, origin: number): MeasuredRect {
  const rect = element.getBoundingClientRect()
  return {
    top: roundHalf(rect.top - origin),
    height: roundHalf(rect.height),
  }
}
