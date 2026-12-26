import { headerOpen } from './sticky-block-headers'

/**
 * Keep the block the reader just collapsed at its sticky anchor in the
 * transcript scrollport.
 *
 * Collapsing removes height below a block's header. When that header was
 * scrolled out of view, the browser keeps the old scroll offset and leaves the
 * reader partway into the next block. Pulling the collapsed block's top back
 * below the open ancestor headers puts the reader at the beginning of that
 * block again.
 *
 * The block's own top does not move when its body collapses, so the layout
 * measured after the DOM update is the same position it had before the toggle.
 * A block whose top is still visible is left alone: only content that was
 * scrolled into is anchored. The correction is a direct assignment during the
 * layout phase, with no smooth animation and no timers.
 */
function headerStackAbove(block: HTMLElement, scroller: HTMLElement): number {
  let stack = 0
  let scope: HTMLElement | null = block

  while (scope) {
    const parent: HTMLElement | null =
      scope.parentElement?.closest<HTMLElement>('[data-block]') ?? null
    if (!parent || !scroller.contains(parent)) break

    for (const child of Array.from(parent.children)) {
      if (!(child instanceof HTMLElement)) continue
      if (!child.hasAttribute('data-block-head')) continue
      if (!(child.compareDocumentPosition(scope) & Node.DOCUMENT_POSITION_FOLLOWING)) {
        continue
      }
      if (child.getClientRects().length === 0) continue
      if (!headerOpen(child, parent)) continue
      stack += child.getBoundingClientRect().height
    }

    scope = parent
  }

  return stack
}

export function anchorCollapsedBlock(block: HTMLElement | null): void {
  if (!block) return
  const scroller = block.closest<HTMLElement>('.transcript-scroll')
  if (!scroller) return

  const blockTop = block.getBoundingClientRect().top
  // The scrollport starts inside the border, at the client box.
  const scrollerTop = scroller.getBoundingClientRect().top + scroller.clientTop
  const stack = headerStackAbove(block, scroller)
  const delta = blockTop - scrollerTop - stack
  if (delta >= 0) return

  const maxScroll = scroller.scrollHeight - scroller.clientHeight
  const target = Math.max(0, Math.min(scroller.scrollTop + delta, maxScroll))
  scroller.scrollTop = target
}

/** A row and where its top was on the screen. */
export interface HeldRow {
  row: HTMLElement
  top: number
}

/**
 * The opened row the reader is at, or null: the last one in `frame` that starts
 * in the upper half of the scrollport or above it. A row that starts further
 * down leaves the reader with what stands before it.
 */
export function openRowAtReader(frame: HTMLElement | null): HeldRow | null {
  const scroller = frame?.closest<HTMLElement>('.transcript-scroll')
  if (!frame || !scroller) return null
  const port = scroller.getBoundingClientRect()
  const middle = port.top + port.height / 2
  return Array.from(
    frame.querySelectorAll<HTMLElement>('[data-block][data-block-open="true"]'),
  )
    .map((row) => ({ row, top: row.getBoundingClientRect().top }))
    .filter(({ row, top }) => row.getClientRects().length > 0 && top <= middle)
    .pop() ?? null
}

/**
 * Scroll by what the row moved, so it stands where it was. The browser's own
 * scroll anchoring does not do it: it gives up when the margin or padding of an
 * element around the row changes.
 */
export function holdRow({ row, top }: HeldRow): void {
  const scroller = row.closest<HTMLElement>('.transcript-scroll')
  if (!scroller || row.getClientRects().length === 0) return
  const moved = row.getBoundingClientRect().top - top
  if (moved !== 0) scroller.scrollTop += moved
}
