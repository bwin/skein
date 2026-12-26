/** A toggle of the transcript. The compaction seam uses a native `<details>`. */
const TOGGLE = '[aria-expanded], summary'
/** One row or message of the transcript, a turn footer included. */
const ENTRY = '[data-block], [data-mm-role], [data-turn], [data-compaction-seam]'
/** Less is rounding. */
const SAME_PX = 0.5

const heightOf = (element: Element) => element.getBoundingClientRect().height

const isOpen = (toggle: Element) =>
  toggle instanceof HTMLDetailsElement
    ? toggle.open
    : toggle.getAttribute('aria-expanded') === 'true'

/** The part of the scroller that a toggle opens. A block head stands for its
 * whole block, because a tool row has no body until its result is there. */
function regionOf(toggle: Element, scroller: HTMLElement): Element | null {
  let region: Element | null
  if (toggle instanceof HTMLDetailsElement) region = toggle
  else if (toggle.hasAttribute('data-block-head')) region = toggle.closest('[data-block]')
  else region = document.getElementById(toggle.getAttribute('aria-controls') ?? '')
  return region && region !== scroller && scroller.contains(region) ? region : null
}

/**
 * Tells the height that the reader's own disclosures add to a scroller from the
 * height of content that arrives on its own.
 *
 * A disclosure is a click on a toggle (Enter and Space click too), followed by the
 * change of that toggle's `aria-expanded` or `open`. The change is seen after the
 * commit and its layout effects, so after `anchorCollapsedBlock`, and before the
 * browser reports new sizes. From then on the opened region's height is counted
 * apart, until it closes or a new entry arrives inside it.
 *
 * @param onToggle the reader opened or closed something; its size is accounted for.
 */
export function watchReaderDisclosures(scroller: HTMLElement, onToggle: () => void) {
  /** Toggles the reader opened, with the last accounted height of their region. */
  const opened = new Map<Element, number>()
  let content = 0
  let clicked: Element | null = null

  const contentHeight = () =>
    Array.from(scroller.children).reduce((sum, child) => sum + heightOf(child), 0)

  const settle = () => {
    content = contentHeight()
    for (const toggle of Array.from(opened.keys())) {
      const region = regionOf(toggle, scroller)
      if (toggle.isConnected) opened.set(toggle, region ? heightOf(region) : 0)
      else opened.delete(toggle)
    }
  }

  const openedGrowth = () => {
    const regions = new Map<Element, number>()
    for (const [toggle, before] of opened) {
      const region = regionOf(toggle, scroller)
      if (region) regions.set(region, heightOf(region) - before)
    }
    let growth = 0
    for (const [region, change] of regions) {
      // A region inside another one is already part of the outer height.
      const inner = Array.from(regions.keys()).some(
        (other) => other !== region && other.contains(region),
      )
      if (!inner) growth += change
    }
    return growth
  }

  /** Whether a DOM change is a new or growing entry inside an opened region, and
   * not late content of the region's own block. */
  const isArrival = (record: MutationRecord, region: Element) => {
    if (!region.contains(record.target)) return false
    for (const node of record.addedNodes) {
      if (node instanceof Element && (node.matches(ENTRY) || node.querySelector(ENTRY))) {
        return true
      }
    }
    const target = record.target instanceof Element ? record.target : record.target.parentElement
    const entry = target?.closest(ENTRY)
    if (!entry || entry === region || !region.contains(entry)) return false
    return !Array.from(opened.keys()).some((toggle) => regionOf(toggle, scroller) === entry)
  }

  const releaseArrivals = (records: MutationRecord[]) => {
    for (const [toggle, before] of Array.from(opened)) {
      const region = regionOf(toggle, scroller)
      if (!region || !records.some((record) => isArrival(record, region))) continue
      // A changed counter or clock moves nothing and is no arrival.
      if (Math.abs(heightOf(region) - before) >= SAME_PX) opened.delete(toggle)
    }
  }

  const changes = new MutationObserver((records) => {
    const toggle = clicked
    if (toggle && records.some((r) => r.type === 'attributes' && r.target === toggle)) {
      clicked = null
      if (isOpen(toggle)) opened.set(toggle, 0)
      else opened.delete(toggle)
      settle()
      onToggle()
    } else if (opened.size > 0) {
      releaseArrivals(records.filter((r) => r.type !== 'attributes'))
    }
  })

  const onClick = (event: MouseEvent) => {
    const hit = event.target instanceof Element ? event.target.closest(TOGGLE) : null
    clicked = hit?.matches('summary') ? hit.parentElement : hit
  }

  changes.observe(scroller, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['aria-expanded', 'open'],
  })
  // Capture: a row may stop the event.
  scroller.addEventListener('click', onClick, true)
  settle()

  return {
    /** Whether anything but the opened regions changed height since `settle`. */
    contentChanged: () =>
      Math.abs(contentHeight() - content - openedGrowth()) >= SAME_PX,
    /** Take the present heights as known. */
    settle,
    /** Other content: forget what was opened. */
    reset() {
      opened.clear()
      clicked = null
      settle()
    },
    stop() {
      changes.disconnect()
      scroller.removeEventListener('click', onClick, true)
    },
  }
}
