// Every open popover and modal is listed here while it is open. The registry
// answers "is this node in an overlay", keeps one popover open at a time across
// all kinds, and knows where focus goes back to.

/** Same names as the hotkey layers; also the value of `data-overlay`. */
export type OverlayLayer = 'popover' | 'modal' | 'palette'

export interface Overlay {
  layer: OverlayLayer
  /** The overlay's own root element; a popover's root is portalled to the body. */
  root: () => HTMLElement | null
  /** The element it was opened from. */
  opener: () => HTMLElement | null
  /** True while it is open only because of hover or focus on its trigger. */
  transient?: () => boolean
  /** Called when another overlay takes its place. */
  displace?: () => void
}

export interface OverlayQuery {
  layer?: OverlayLayer
  /** Only overlays opened from inside this element, directly or through another one. */
  openedFrom?: Element | null
}

/** Open overlays, oldest first. */
const overlays: Overlay[] = []

/**
 * List an overlay as open. Any open popover is displaced first: a second popover
 * replaces it, and a modal covers it. So an open popover is always the topmost
 * overlay, which is why it comes first in the Escape order.
 */
export function registerOverlay(overlay: Overlay): () => void {
  for (const other of overlays.filter((entry) => entry.layer === 'popover')) {
    other.displace?.()
  }
  overlays.push(overlay)
  return () => {
    const index = overlays.indexOf(overlay)
    if (index >= 0) overlays.splice(index, 1)
  }
}

/** The overlay whose root contains `node`; the innermost if roots are nested. */
function overlayAround(node: Node): Overlay | undefined {
  let innermost: Overlay | undefined
  for (const entry of overlays) {
    const root = entry.root()
    if (!root?.contains(node)) continue
    if (!innermost || innermost.root()?.contains(root)) innermost = entry
  }
  return innermost
}

function openedFrom(overlay: Overlay, container: Element): boolean {
  const seen = new Set<Overlay>()
  let current: Overlay | undefined = overlay
  while (current && !seen.has(current)) {
    seen.add(current)
    const opener = current.opener()
    if (!opener) return false
    if (container.contains(opener)) return true
    current = overlayAround(opener)
  }
  return false
}

function matching({ layer, openedFrom: container }: OverlayQuery): Overlay[] {
  return overlays.filter(
    (entry) =>
      (!layer || entry.layer === layer) &&
      (!container || openedFrom(entry, container)),
  )
}

/** Is any overlay open that matches the query? */
export function isOverlayOpen(query: OverlayQuery = {}): boolean {
  return matching(query).length > 0
}

/** Is this node inside an open overlay? Accepts an event target as it comes. */
export function isInOverlay(
  node: EventTarget | null,
  query: OverlayQuery = {},
): boolean {
  return (
    node instanceof Node &&
    matching(query).some((entry) => entry.root()?.contains(node))
  )
}

/** Is the mouse pointer over an open overlay, whatever has focus? */
export function isPointerInOverlay(query: OverlayQuery = {}): boolean {
  return matching(query).some((entry) => entry.root()?.matches(':hover'))
}

/** A popover the user opened on purpose is not replaced by a hover. */
export function hasPinnedPopover(): boolean {
  return overlays.some(
    (entry) => entry.layer === 'popover' && !entry.transient?.(),
  )
}

/** Modals rank above the palette; among equals the last one opened is on top. */
export function isTopModal(overlay: Overlay): boolean {
  const last = (layer: OverlayLayer) =>
    overlays.filter((entry) => entry.layer === layer).at(-1)
  return (last('modal') ?? last('palette')) === overlay
}

/**
 * Where focus can go back to: the element that has it now and, if that element
 * is itself inside an overlay, the opener of that overlay, and so on. The later
 * ones count when an earlier one is gone by then.
 */
export function focusReturnPath(): HTMLElement[] {
  const path: HTMLElement[] = []
  let node: Element | null = document.activeElement
  while (
    node instanceof HTMLElement &&
    node !== document.body &&
    !path.includes(node)
  ) {
    path.push(node)
    node = overlayAround(node)?.opener() ?? null
  }
  return path
}

let returning = false

/** Focus the first element that accepts it. */
export function returnFocus(path: (HTMLElement | null)[]): void {
  returning = true
  try {
    for (const element of path) {
      if (!element?.isConnected) continue
      element.focus({ preventScroll: true })
      if (document.activeElement === element) return
      // The opener folded away: use the control that opens its layer again.
      const folded = element.closest('[inert][id]')
      const standIn =
        folded &&
        document.querySelector<HTMLElement>(
          `[aria-controls="${CSS.escape(folded.id)}"]`,
        )
      standIn?.focus({ preventScroll: true })
      // Opening may move focus on at once (the bar hands it to the prompt), so
      // the stand-in need not hold it: any element that does is enough.
      if (standIn && document.activeElement !== document.body) return
    }
  } finally {
    returning = false
  }
}

/** True inside the focus event caused by `returnFocus`: do not open on it. */
export function isReturningFocus(): boolean {
  return returning
}
