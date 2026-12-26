// Where a fixed, portalled overlay goes next to its anchor. Pure geometry: the
// menus, the context popover and the tooltip all place themselves with this.

export type OverlaySide = 'above' | 'below'
export type OverlayAlign = 'start' | 'center' | 'end'

export interface AnchorRect {
  left: number
  right: number
  top: number
  bottom: number
}

export interface PlacementRequest {
  anchor: AnchorRect
  size: { width: number; height: number }
  viewport: { width: number; height: number }
  /** Preferred side of the anchor. */
  side: OverlaySide
  align: OverlayAlign
  /** Distance to the anchor in px. Defaults to 0. */
  gap?: number
  /** `start` only: align to the anchor's right edge when the left one overflows. */
  flipAlign?: boolean
  /**
   * When the preferred side has no room: `overflow` always takes the other
   * side and, if that has no room either, rests on the bottom margin;
   * `more-room` takes the other side only if it is the larger one.
   */
  flip?: 'overflow' | 'more-room'
}

export interface Placement {
  left: number
  top: number
  side: OverlaySide
}

/** Smallest distance to every viewport edge. */
export const VIEWPORT_MARGIN = 8

/** The lower bound wins when the range is empty. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

function alignedLeft(request: PlacementRequest): number {
  const { anchor, size, viewport, align, flipAlign } = request
  if (align === 'end') return anchor.right - size.width
  if (align === 'center') {
    return anchor.left + (anchor.right - anchor.left) / 2 - size.width / 2
  }
  const overflows = anchor.left + size.width > viewport.width - VIEWPORT_MARGIN
  return flipAlign && overflows ? anchor.right - size.width : anchor.left
}

export function placeOverlay(request: PlacementRequest): Placement {
  const { anchor, size, viewport, gap = 0, flip = 'overflow' } = request
  const lowestTop = viewport.height - VIEWPORT_MARGIN - size.height
  const topOn = (side: OverlaySide) =>
    side === 'above' ? anchor.top - gap - size.height : anchor.bottom + gap
  const fits = (side: OverlaySide) =>
    side === 'above' ? topOn(side) >= VIEWPORT_MARGIN : topOn(side) <= lowestTop
  const room = (side: OverlaySide) =>
    side === 'above' ? anchor.top : viewport.height - anchor.bottom

  let side = request.side
  if (!fits(side)) {
    const other: OverlaySide = side === 'above' ? 'below' : 'above'
    if (flip === 'overflow' || room(other) > room(side)) side = other
  }
  const wanted = flip === 'overflow' && !fits(side) ? lowestTop : topOn(side)

  return {
    left: clamp(
      alignedLeft(request),
      VIEWPORT_MARGIN,
      viewport.width - VIEWPORT_MARGIN - size.width,
    ),
    top: clamp(wanted, VIEWPORT_MARGIN, lowestTop),
    side,
  }
}
