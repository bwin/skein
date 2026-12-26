import { watchReaderDisclosures } from './reader-disclosures'

/** Closer to the end than this and the view follows new content. */
export const STICK_THRESHOLD_PX = 80

export interface ScrollBox {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}

/**
 * Whether to follow after a scroll event. Near the end: yes. Further away only an
 * upward move stops it: content can grow between our own scroll and its event,
 * and that growth is not the reader leaving. A hidden box has no height and says
 * nothing.
 */
export function followsAfterScroll(
  following: boolean,
  box: ScrollBox,
  lastTop: number,
): boolean {
  if (box.clientHeight === 0) return following
  const distance = box.scrollHeight - box.scrollTop - box.clientHeight
  if (distance < STICK_THRESHOLD_PX) return true
  return box.scrollTop < lastTop ? false : following
}

/**
 * Keep the end of a scroller in view while the reader is there: start at the end,
 * follow every change of the content's or the scroller's own size (new messages,
 * a late image, a resized pane), and leave a reader who scrolled up alone.
 *
 * What the reader opens or closes does not scroll: the row they clicked stays
 * where it is. If that leaves the end out of reach, following stops until the
 * reader comes back to it.
 */
export function followEnd(scroller: HTMLElement) {
  let following = true
  let lastTop = 0

  /** At the end the position is ours. The browser's scroll anchoring would fight
   * it: when content shrinks at the end it remembers the offset it had to give up,
   * and scrolls back as soon as there is height again. A reader further up needs it. */
  const setFollowing = (next: boolean) => {
    following = next
    scroller.style.overflowAnchor = next ? 'none' : ''
  }

  const toEnd = () => {
    if (scroller.clientHeight === 0) return
    scroller.scrollTop = scroller.scrollHeight
    lastTop = scroller.scrollTop
  }

  const nearEnd = () =>
    scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < STICK_THRESHOLD_PX

  const onScroll = () => {
    if (scroller.clientHeight === 0) return
    setFollowing(followsAfterScroll(following, scroller, lastTop))
    lastTop = scroller.scrollTop
  }

  const disclosures = watchReaderDisclosures(scroller, () => {
    setFollowing(nearEnd())
    lastTop = scroller.scrollTop
  })

  // Size callbacks run after the frame's scroll events and before it paints: a
  // scroll up in the same frame wins, and a followed change never shows late.
  const sizes = new ResizeObserver((entries) => {
    if (scroller.clientHeight === 0) return
    if (following) {
      const resized = entries.some((entry) => entry.target === scroller)
      if (resized || disclosures.contentChanged()) toEnd()
      else setFollowing(nearEnd())
    }
    disclosures.settle()
  })
  const watch = (node: Node) => {
    // The border box, so that a change of the content's padding counts.
    if (node instanceof Element) sizes.observe(node, { box: 'border-box' })
  }
  const children = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.removedNodes) {
        if (node instanceof Element) sizes.unobserve(node)
      }
      record.addedNodes.forEach(watch)
    }
  })

  watch(scroller)
  scroller.childNodes.forEach(watch)
  children.observe(scroller, { childList: true })
  scroller.addEventListener('scroll', onScroll, { passive: true })
  setFollowing(true)
  toEnd()

  return {
    /** Other content: go to its end and follow it. */
    restart() {
      setFollowing(true)
      toEnd()
      disclosures.reset()
    },
    stop() {
      scroller.style.overflowAnchor = ''
      disclosures.stop()
      sizes.disconnect()
      children.disconnect()
      scroller.removeEventListener('scroll', onScroll)
    },
  }
}
