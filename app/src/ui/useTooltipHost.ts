import { useLayoutEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { nearestFocusable } from './focusable'

// A tooltip on text or a dot inside a button takes hover and focus from the
// button. Several tooltips can share one button (the dot and the title of a
// session row), so each button has one set of listeners that picks which opens.

interface HostedTooltip {
  anchor: () => HTMLElement | null
  scheduleOpen: () => void
  show: () => void
  close: () => void
}

interface Host {
  tooltips: Set<HostedTooltip>
  remove: () => void
}

const hosts = new WeakMap<HTMLElement, Host>()

function createHost(element: HTMLElement): Host {
  const tooltips = new Set<HostedTooltip>()
  let hovered: HostedTooltip | null = null
  let pressed = false
  let pressTimer = 0

  const firstInDom = () =>
    [...tooltips].reduce<HostedTooltip | null>((first, next) => {
      const a = first?.anchor()
      const b = next.anchor()
      if (!a || !b) return first ?? next
      const precedes = b.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING
      return precedes ? next : first
    }, null)

  /** One tooltip answers for the whole button; several only for their own child. */
  const under = (target: Node) =>
    tooltips.size === 1
      ? firstInDom()
      : ([...tooltips].find((entry) => entry.anchor()?.contains(target)) ?? null)

  const closeAll = () => {
    hovered = null
    for (const entry of tooltips) entry.close()
  }
  const onPointerOver = (event: PointerEvent) => {
    if (event.pointerType === 'touch') return
    const next = under(event.target as Node)
    if (next === hovered) return
    hovered?.close()
    hovered = next
    next?.scheduleOpen()
  }
  const onPointerDown = () => {
    // The press also focuses the button; that must not open it again. `hovered`
    // stays, so it opens on the next entry and not on the next move.
    pressed = true
    for (const entry of tooltips) entry.close()
    window.clearTimeout(pressTimer)
    pressTimer = window.setTimeout(() => {
      pressed = false
    }, 0)
  }
  const onFocus = () => {
    if (!pressed) firstInDom()?.show()
  }

  element.addEventListener('pointerover', onPointerOver)
  element.addEventListener('pointerleave', closeAll)
  element.addEventListener('pointerdown', onPointerDown)
  element.addEventListener('focus', onFocus)
  element.addEventListener('blur', closeAll)
  return {
    tooltips,
    remove() {
      window.clearTimeout(pressTimer)
      element.removeEventListener('pointerover', onPointerOver)
      element.removeEventListener('pointerleave', closeAll)
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('focus', onFocus)
      element.removeEventListener('blur', closeAll)
    },
  }
}

function join(element: HTMLElement, tooltip: HostedTooltip): () => void {
  const host = hosts.get(element) ?? createHost(element)
  hosts.set(element, host)
  host.tooltips.add(tooltip)
  return () => {
    host.tooltips.delete(tooltip)
    if (host.tooltips.size > 0) return
    host.remove()
    hosts.delete(element)
  }
}

/** Adds one id to `aria-describedby` and takes only that id out again. */
function describe(element: HTMLElement, id: string): () => void {
  const ids = () =>
    (element.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean)
  const write = (next: string[]) => {
    if (next.length) element.setAttribute('aria-describedby', next.join(' '))
    else element.removeAttribute('aria-describedby')
  }
  write([...ids(), id])
  return () => write(ids().filter((entry) => entry !== id))
}

interface TooltipHostOptions extends Omit<HostedTooltip, 'anchor'> {
  enabled: boolean
  anchorRef: RefObject<HTMLElement | null>
  /** Id of the bubble while it is visible. */
  descriptionId: string | null
}

/**
 * Attach a tooltip to the nearest focusable ancestor of its anchor. The ref is
 * null when it is not enabled, when there is no such ancestor, or when the
 * anchor can take focus itself; the anchor then keeps its own handlers.
 */
export function useTooltipHost({
  enabled,
  anchorRef,
  descriptionId,
  scheduleOpen,
  show,
  close,
}: TooltipHostOptions): RefObject<HTMLElement | null> {
  const hostRef = useRef<HTMLElement | null>(null)

  useLayoutEffect(() => {
    const anchor = anchorRef.current
    if (!enabled || !anchor) return
    const host = nearestFocusable(anchor)
    if (!host || host === anchor) return
    hostRef.current = host
    const leave = join(host, {
      anchor: () => anchorRef.current,
      scheduleOpen,
      show,
      close,
    })
    return () => {
      hostRef.current = null
      leave()
    }
  }, [enabled, anchorRef, scheduleOpen, show, close])

  useLayoutEffect(() => {
    if (!descriptionId || !hostRef.current) return
    return describe(hostRef.current, descriptionId)
  }, [descriptionId])

  return hostRef
}
