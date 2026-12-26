import { useLayoutEffect, useRef, useState } from 'react'
import { useAnchoredDisclosure } from '../../ui/useAnchoredDisclosure'

const USER_CLAMP_LINES = 3
const USER_TOGGLE_LINES = 4

/**
 * Count rendered text line boxes. A Range per text node ignores block-level
 * pseudo boxes and paragraph margins, so four typed lines with paragraph
 * breaks still count as four. `scrollHeight / lineHeight` is the fallback for
 * content with no text nodes.
 */
function renderedTextLines(element: HTMLElement, lineHeight: number): number {
  const walker = element.ownerDocument.createTreeWalker(
    element,
    NodeFilter.SHOW_TEXT,
  )
  const tops: number[] = []
  let node = walker.nextNode()
  while (node) {
    // The clamp marker is decorative and absolutely positioned; it must not
    // add a line to the measured body or make a fitting message look longer.
    if (node.parentElement?.closest('.text-clamp-ellipsis')) {
      node = walker.nextNode()
      continue
    }
    if (node.textContent?.trim()) {
      const range = element.ownerDocument.createRange()
      range.selectNodeContents(node)
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width < 1 || rect.height < 1) continue
        if (!tops.some((top) => Math.abs(top - rect.top) < 2)) {
          tops.push(rect.top)
        }
      }
      range.detach()
    }
    node = walker.nextNode()
  }
  if (tops.length > 0) return tops.length
  return lineHeight > 0 ? Math.ceil(element.scrollHeight / lineHeight) : 0
}

function lineHeightOf(element: HTMLElement): number {
  const style = window.getComputedStyle(element)
  const fontSize = Number.parseFloat(style.fontSize)
  const lineHeight = Number.parseFloat(style.lineHeight)
  if (Number.isFinite(lineHeight) && lineHeight > 0) return lineHeight
  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize * 1.66 : 0
}

/** The text's line count and its height at the clamp, or null when it has no box. */
function measureClamp(body: HTMLElement) {
  if (body.getClientRects().length === 0) return null
  // A bash row measures the command, not the quiet kicker above it: the
  // kicker is a fixed label and must not count as a message line. The
  // clamp then keeps the kicker plus three command lines; the same
  // four-line threshold as prose decides whether there is a toggle.
  const command = body.querySelector<HTMLElement>('.text-bash-command')
  const measured = command ?? body
  const lineHeight = lineHeightOf(measured)
  if (lineHeight <= 0) return null
  const offset = command
    ? Math.max(
        0,
        command.getBoundingClientRect().top - body.getBoundingClientRect().top,
      )
    : 0
  return {
    lines: renderedTextLines(measured, lineHeight),
    height: Math.round(offset + lineHeight * USER_CLAMP_LINES),
  }
}

/**
 * The clamp of a user message: more than four lines collapse to three.
 *
 * Only the typed text is measured; attachments never affect the line count. The
 * full Markdown stays mounted: collapse is a max-height box, not a second
 * rendering. While the message is hidden (a closed branch, the pane of another
 * agent) it has no lines to count, so the last answer and the reader's choice
 * stay.
 */
export function useUserClamp(text: string) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const [collapsible, setCollapsible] = useState(false)
  const [clampHeight, setClampHeight] = useState(0)
  const [showFull, setShowFull] = useState(false)
  // Controlled, so that losing the clamp in a wider pane is not anchored.
  const { open, toggle, anchorRef, bodyId } = useAnchoredDisclosure<HTMLElement>({
    open: showFull,
    onOpenChange: setShowFull,
  })

  useLayoutEffect(() => {
    const body = bodyRef.current
    if (!body) return
    let frame = 0
    const measure = () => {
      frame = 0
      const clamp = measureClamp(body)
      if (!clamp) return
      setClampHeight(clamp.height)
      setCollapsible(clamp.lines > USER_TOGGLE_LINES)
      if (clamp.lines <= USER_TOGGLE_LINES) setShowFull(false)
    }
    const schedule = () => {
      if (frame) return
      frame = window.requestAnimationFrame(measure)
    }

    measure()
    const observer = new ResizeObserver(schedule)
    observer.observe(body)
    window.addEventListener('resize', schedule)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [text])

  return { bodyRef, bodyId, anchorRef, collapsible, clampHeight, open, toggle }
}
