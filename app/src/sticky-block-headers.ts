/**
 * Sticky headers for open transcript blocks.
 *
 * A header only sticks while its own block and every ancestor block are open.
 * Its top offset is the measured height of every open header above it:
 * ancestor task heads and branch toggles, plus earlier headers in the same
 * scope. Siblings therefore replace each other, while nested headers stack.
 *
 * The manager is DOM-based on purpose. Block open state lives in several React
 * components and the branch can be replaced while the scroller stays mounted,
 * so a single observer keeps the offsets current without lifting expansion
 * state into another store.
 */
const BLOCK = '[data-block]'
const HEADER = '[data-block-head]'

function directHeaders(block: HTMLElement): HTMLElement[] {
  return Array.from(block.children).filter(
    (node): node is HTMLElement =>
      node instanceof HTMLElement && node.hasAttribute('data-block-head'),
  )
}

function blockOpen(block: HTMLElement): boolean {
  return block.dataset.blockOpen !== 'false'
}

/**
 * Whether a header sticks: its block is open, and so is the part it toggles. A
 * header that does not stick takes no room in the stack above a later one.
 */
export function headerOpen(header: HTMLElement, block: HTMLElement): boolean {
  if (header.dataset.stickyOpen === 'false') return false
  return blockOpen(block)
}

function visible(element: HTMLElement): boolean {
  return element.getClientRects().length > 0
}

function before(a: Node, b: Node): boolean {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
}

function scopeChain(block: HTMLElement, scroller: HTMLElement): HTMLElement[] {
  const chain: HTMLElement[] = []
  let current: HTMLElement | null = block
  while (current && scroller.contains(current)) {
    chain.unshift(current)
    current =
      current.parentElement?.closest<HTMLElement>(BLOCK) ?? null
  }
  return chain
}

function stickyTop(
  header: HTMLElement,
  block: HTMLElement,
  chain: HTMLElement[],
): number {
  let top = 0
  for (const scope of chain) {
    const headers = directHeaders(scope)
    const relevant =
      scope === block
        ? headers.slice(0, Math.max(0, headers.indexOf(header)))
        : headers.filter((candidate) => before(candidate, block))
    for (const candidate of relevant) {
      if (!visible(candidate)) continue
      if (!headerOpen(candidate, scope)) continue
      top += candidate.getBoundingClientRect().height
    }
  }
  return Math.round(top)
}

/**
 * Layer plan. Every transcript header stays below the overlays that can cover
 * it: the minimap hover legend is 30, the session rail drawer at <=1100px is
 * 50 and the minimap preview is 80. Nested headers climb within the plan so an
 * inner stack still paints above its outer one, but even the deepest task head
 * is capped below 30. Keep the internal order task > task-toggle > group >
 * hand-back > tool.
 */
const MAX_DEPTH_LAYER = 3

function depthLayer(depth: number): number {
  return Math.min(Math.max(depth - 1, 0), MAX_DEPTH_LAYER)
}

function stickyZ(header: HTMLElement, depth: number): number {
  const layer = depthLayer(depth)
  if (header.classList.contains('task-head')) return 24 + layer
  if (header.classList.contains('task-toggle')) return 19 + layer
  if (header.dataset.blockHead === 'tool-group') return 14 + layer
  if (header.classList.contains('handback-head')) return 10 + layer
  return 6 + layer
}

function clear(header: HTMLElement): void {
  header.classList.remove('is-sticky', 'is-stuck')
  header.style.top = ''
  header.style.zIndex = ''
}

export function installStickyBlockHeaders(scroller: HTMLElement): () => void {
  let offsetFrame = 0
  let stuckFrame = 0
  let headers: HTMLElement[] = []
  const observed = new Set<HTMLElement>()

  const headerObserver = new ResizeObserver(() => scheduleOffsets())
  const scrollerObserver = new ResizeObserver(() => scheduleOffsets())
  scrollerObserver.observe(scroller)

  const syncObserved = () => {
    for (const header of observed) {
      if (header.isConnected) continue
      headerObserver.unobserve(header)
      observed.delete(header)
    }
    for (const header of headers) {
      if (observed.has(header)) continue
      headerObserver.observe(header)
      observed.add(header)
    }
  }

  const updateStuck = () => {
    const base = scroller.getBoundingClientRect().top + scroller.clientTop
    for (const header of headers) {
      if (!header.classList.contains('is-sticky')) {
        header.classList.remove('is-stuck')
        continue
      }
      const top = Number.parseFloat(header.style.top) || 0
      const delta = header.getBoundingClientRect().top - base - top
      header.classList.toggle('is-stuck', Math.abs(delta) <= 0.75)
    }
  }

  const updateOffsets = () => {
    offsetFrame = 0
    headers = Array.from(scroller.querySelectorAll<HTMLElement>(HEADER))
    syncObserved()

    for (const header of headers) {
      const block = header.closest<HTMLElement>(BLOCK)
      if (
        !block ||
        !visible(header) ||
        !headerOpen(header, block)
      ) {
        clear(header)
        continue
      }

      const chain = scopeChain(block, scroller)
      if (!chain.every((scope) => blockOpen(scope))) {
        clear(header)
        continue
      }

      const top = stickyTop(header, block, chain)
      header.classList.add('is-sticky')
      header.style.top = `${top}px`
      header.style.zIndex = String(stickyZ(header, chain.length))
    }

    updateStuck()
  }

  function scheduleOffsets(): void {
    if (offsetFrame) return
    offsetFrame = window.requestAnimationFrame(updateOffsets)
  }

  const scheduleStuck = () => {
    if (stuckFrame) return
    stuckFrame = window.requestAnimationFrame(() => {
      stuckFrame = 0
      updateStuck()
    })
  }

  const mutation = new MutationObserver(() => {
    scheduleOffsets()
  })
  mutation.observe(scroller, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      'data-block-open',
      'data-sticky-open',
      'aria-expanded',
      'hidden',
    ],
  })

  scroller.addEventListener('scroll', scheduleStuck, { passive: true })
  window.addEventListener('resize', scheduleOffsets)
  scheduleOffsets()

  return () => {
    if (offsetFrame) window.cancelAnimationFrame(offsetFrame)
    if (stuckFrame) window.cancelAnimationFrame(stuckFrame)
    mutation.disconnect()
    headerObserver.disconnect()
    scrollerObserver.disconnect()
    scroller.removeEventListener('scroll', scheduleStuck)
    window.removeEventListener('resize', scheduleOffsets)
    for (const header of headers) clear(header)
    headers = []
    observed.clear()
  }
}
