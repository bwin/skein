// A session stage is as tall as the app's window; below 1180px the canvas
// scrolls and the stage starts under the scenario's head. The transcript already
// ends at its last message, but that end can sit below the fold. On entry the
// canvas starts at the top, then scrolls just far enough to show that message,
// and not at all when it is in view. It is done when that place stops moving.
import { useEffect, type RefObject } from 'react'

const ATTEMPTS = 120
const SETTLE_FRAMES = 10
const MARGIN = 24

function lastBlock(panel: HTMLElement): Element | null {
  const transcript = panel.querySelector('.transcript-scroll .transcript')
  return transcript?.lastElementChild ?? null
}

/**
 * Where the block's bottom edge will be once its transcript has followed its
 * end. The transcript scrolls to the end in steps while it renders, so the
 * block's own position, read in between, says where it was and not where it
 * rests: a canvas scrolled to that position stays scrolled when the block moves.
 */
function restingBottom(block: Element): number {
  const scroller = block.closest<HTMLElement>('.transcript-scroll')
  const unfollowed = scroller
    ? Math.max(0, scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop)
    : 0
  return block.getBoundingClientRect().bottom - unfollowed
}

/**
 * Puts the canvas where the last block shows with a margin below it, and at the
 * top when it shows there. The result depends on the layout only, never on how
 * far the transcript has followed or what an earlier frame measured. Returns
 * where the canvas rests, or null while there is no block to reach.
 */
function reveal(panel: HTMLElement): number | null {
  const block = lastBlock(panel)
  const canvas = panel.closest<HTMLElement>('.mock-canvas')
  if (!block || !canvas) return null
  const below = restingBottom(block) + MARGIN - canvas.getBoundingClientRect().bottom
  const top = Math.max(0, canvas.scrollTop + below)
  if (top !== canvas.scrollTop) canvas.scrollTop = top
  return canvas.scrollTop
}

/**
 * Show the last message of a session stage once it has rendered. `enabled` is
 * false for a scenario whose single transcript is not the stage (crew-two shows
 * two panes; the playgrounds scroll as a page).
 */
export function useShowLastOnEntry(
  panelRef: RefObject<HTMLElement>,
  enabled: boolean,
  mountKey: string,
): void {
  useEffect(() => {
    // The canvas is one element for every scenario: a new one starts at the top.
    panelRef.current?.closest<HTMLElement>('.mock-canvas')?.scrollTo({ top: 0 })
    if (!enabled) return
    let frame = 0
    let attempts = 0
    let settled = 0
    let rest: number | null = null
    const run = () => {
      const panel = panelRef.current
      const next = panel ? reveal(panel) : null
      // Settled when the rest has not moved for several frames in a row: the
      // transcript keeps growing after its last block exists.
      settled = next !== null && next === rest ? settled + 1 : 0
      rest = next
      attempts += 1
      if (settled < SETTLE_FRAMES && attempts < ATTEMPTS) frame = requestAnimationFrame(run)
    }
    frame = requestAnimationFrame(run)
    return () => cancelAnimationFrame(frame)
  }, [panelRef, enabled, mountKey])
}
