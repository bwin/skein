import {
  useMemo,
  useRef,
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'

const LIST = '.entry-list'
const FOOTER = '.turn-footer[data-turn]'

/** The footers of a list's own turns; a nested list keeps its own. */
function footersOf(list: Element): HTMLElement[] {
  return Array.from(list.querySelectorAll<HTMLElement>(FOOTER)).filter(
    (footer) => footer.closest(LIST) === list,
  )
}

/**
 * Resolve the turn under a viewport y coordinate from the footers alone.
 *
 * A footer is the last box of its turn, so the first footer whose bottom edge
 * is at or below the pointer belongs to the turn above it. The bottom margin
 * before that footer, and the footer's own reserved slot, therefore resolve to
 * the same turn even though neither carries a `[data-turn]` element: a hover
 * that crosses them must not drop the reveal. The turn's first entry bounds
 * the top, so hovering a user message or the gap above it reveals nothing.
 * Footers are emitted in document order, so their bottoms are monotonic and a
 * binary search is enough even on a 100+ turn transcript.
 */
function footerAtY(list: Element, y: number): HTMLElement | null {
  // A collapsed half-turn hides its footer with the body; a display:none footer
  // has a zero rect and would break the monotonic bottom search below.
  const visible = footersOf(list).filter(
    (footer) => footer.getClientRects().length > 0,
  )
  let low = 0
  let high = visible.length - 1
  let found: HTMLElement | null = null
  while (low <= high) {
    const mid = (low + high) >> 1
    if (visible[mid].getBoundingClientRect().bottom >= y) {
      found = visible[mid]
      high = mid - 1
    } else {
      low = mid + 1
    }
  }
  if (!found) return null

  let first: Element | null = found.previousElementSibling
  let top = found.getBoundingClientRect().top
  while (
    first instanceof HTMLElement &&
    first.dataset.turn === found.dataset.turn
  ) {
    top = first.getBoundingClientRect().top
    first = first.previousElementSibling
  }
  return y >= top ? found : null
}

/** The footer of the turn that holds `from` in this list. */
function footerHolding(list: Element, from: Element): HTMLElement | null {
  const holder = from.closest<HTMLElement>('[data-turn]')
  if (!holder || holder.closest(LIST) !== list) return null
  return (
    footersOf(list).find(
      (footer) => footer.dataset.turn === holder.dataset.turn,
    ) ?? null
  )
}

/**
 * The footers of every turn around an element, innermost first. Turn numbers
 * restart in each list, so a turn is only looked up in its own list. An element
 * in a branch transcript is inside a branch turn and inside the turn of the
 * card that shows the branch; both footers belong to it.
 *
 * With `y`, a list that has no turn element under the pointer is resolved by
 * position (see `footerAtY`).
 */
function footersAround(
  root: Element | null,
  target: EventTarget | null,
  y: number | null,
): HTMLElement[] {
  if (!root || !(target instanceof Element)) return []
  const found: HTMLElement[] = []
  let from = target
  let list = target.closest(LIST) ?? root.querySelector(LIST)
  while (list && root.contains(list)) {
    const footer =
      footerHolding(list, from) ?? (y === null ? null : footerAtY(list, y))
    if (footer) found.push(footer)
    from = list
    list = list.parentElement?.closest(LIST) ?? null
  }
  return found
}

function setRevealed(footer: HTMLElement, revealed: boolean) {
  const value = revealed ? 'true' : 'false'
  if (footer.getAttribute('data-revealed') !== value) {
    footer.setAttribute('data-revealed', value)
  }
}

/**
 * Reveal a turn's footer while the turn is hovered or holds the focus.
 *
 * The state lives on the footer itself, not in React state: moving across a
 * long transcript must not re-render the entry list. The attribute is not in
 * the minimap's mutation filter, so a reveal never triggers a remeasure.
 *
 * A message and its footer are separated by the last entry's bottom margin,
 * and the footer's own slot is empty while concealed. Resolving the turn by
 * pointer position treats all three as one continuous hover target.
 */
export function useTurnReveal(rootRef: RefObject<HTMLElement | null>) {
  const hoveredRef = useRef<HTMLElement[]>([])

  return useMemo(() => {
    const hover = (next: HTMLElement[]) => {
      for (const footer of hoveredRef.current) {
        if (!next.includes(footer)) setRevealed(footer, false)
      }
      for (const footer of next) {
        if (!hoveredRef.current.includes(footer)) setRevealed(footer, true)
      }
      hoveredRef.current = next
    }
    return {
      onPointerMove: (event: ReactPointerEvent) =>
        hover(footersAround(rootRef.current, event.target, event.clientY)),
      onPointerLeave: () => hover([]),
      onFocus: (event: ReactFocusEvent) => {
        for (const footer of footersAround(rootRef.current, event.target, null)) {
          setRevealed(footer, true)
        }
      },
      onBlur: (event: ReactFocusEvent) => {
        const next = footersAround(rootRef.current, event.relatedTarget, null)
        for (const footer of footersAround(rootRef.current, event.target, null)) {
          if (!next.includes(footer)) setRevealed(footer, false)
        }
      },
    }
  }, [rootRef])
}
