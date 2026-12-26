import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, ReactNode, RefObject } from 'react'
import { registerHotkeys } from '../../hotkeys'
import { focusIsLost, tabbableIn } from '../../ui/focusable'
import {
  focusReturnPath,
  isInOverlay,
  isTopModal,
  registerOverlay,
  returnFocus,
} from '../../ui/overlay-registry'
import type { Overlay } from '../../ui/overlay-registry'

export type ModalDismissReason = 'escape' | 'scrim'

export interface ModalProps {
  /**
   * The layer it is drawn on: the `--z-*` token of the same name. `palette`
   * also takes the palette's place in the Escape order; the others are modals.
   */
  layer: 'settings' | 'palette' | 'consent'
  /** Escape, or a press on the scrim. The caller unmounts the modal. */
  onDismiss: (reason: ModalDismissReason) => void
  /** Defaults to true. With false a press on the scrim does nothing at all. */
  dismissOnScrim?: boolean
  /** Takes focus on open. Defaults to the dialog itself. */
  initialFocusRef?: RefObject<HTMLElement | null>
  /** Accessible name; use `labelledBy` instead when the title is visible. */
  label?: string
  labelledBy?: string
  describedBy?: string
  scrimClassName?: string
  className?: string
  children: ReactNode
}

/** A specimen inside an inert or hidden preview takes no focus and no keys. */
function isOperable(element: HTMLElement): boolean {
  return element.closest('[inert], [aria-hidden="true"]') === null
}

/** Keeps Tab inside `root`. Returns true when it moved focus itself. */
function trapTab(event: KeyboardEvent, root: HTMLElement): boolean {
  if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) {
    return false
  }
  const active = document.activeElement
  // A popover opened from the dialog is portalled and handles its own Tab.
  if (isInOverlay(active, { layer: 'popover' })) return false
  const stops = tabbableIn(root)
  if (stops.length === 0) return true
  const from = event.shiftKey ? stops[0] : stops[stops.length - 1]
  const to = event.shiftKey ? stops[stops.length - 1] : stops[0]
  const outside = !root.contains(active)
  if (!outside && active !== from && !(event.shiftKey && active === root)) {
    return false
  }
  to.focus()
  return true
}

/**
 * Focus that reaches the page behind the dialog without a press (code moving
 * focus, Tab from the browser's toolbar) is brought back. A press outside the
 * scrim is left alone: what the user can press is not behind this dialog.
 */
function guardFocus(root: HTMLElement, isTop: () => boolean): () => void {
  let last: HTMLElement | null = null
  let pressed = false
  let pressTimer = 0
  const isInside = (node: EventTarget | null) =>
    root.contains(node as Node) || isInOverlay(node, { layer: 'popover' })

  const bringBack = () => {
    if (!root.isConnected || !isTop() || isInside(document.activeElement)) return
    const target = last?.isConnected ? last : root
    target.focus({ preventScroll: true })
  }
  const onFocusIn = (event: FocusEvent) => {
    if (root.contains(event.target as Node)) last = event.target as HTMLElement
    // Not at once: a script may focus a helper element and remove it again.
    else if (!pressed && !isInside(event.target)) queueMicrotask(bringBack)
  }
  const onPointerDown = () => {
    pressed = true
    window.clearTimeout(pressTimer)
    pressTimer = window.setTimeout(() => {
      pressed = false
    }, 0)
  }
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('pointerdown', onPointerDown, true)
  return () => {
    window.clearTimeout(pressTimer)
    document.removeEventListener('focusin', onFocusIn)
    document.removeEventListener('pointerdown', onPointerDown, true)
  }
}

/**
 * The one modal shell: scrim, focus trap, Escape, focus back to where it was.
 * It is open while it is mounted. It renders in place, not in a portal, so a
 * story stage can contain it.
 */
export function Modal({
  layer,
  onDismiss,
  dismissOnScrim = true,
  initialFocusRef,
  label,
  labelledBy,
  describedBy,
  scrimClassName = '',
  className = '',
  children,
}: ModalProps) {
  const scrimRef = useRef<HTMLDivElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const dismissRef = useRef(onDismiss)
  // Read while rendering: an `autoFocus` child takes focus before any effect.
  const [returnPath] = useState(focusReturnPath)
  const heldFocusRef = useRef(false)
  const overlayLayer = layer === 'palette' ? 'palette' : 'modal'

  useLayoutEffect(() => {
    dismissRef.current = onDismiss
  })

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root || !isOperable(root)) return
    const overlay: Overlay = {
      layer: overlayLayer,
      // The scrim belongs to the overlay; it is the element with `data-overlay`.
      root: () => scrimRef.current,
      opener: () => returnPath.find((element) => element.isConnected) ?? null,
    }
    const removeOverlay = registerOverlay(overlay)
    const removeHotkeys = registerHotkeys({
      layer: overlayLayer,
      blocking: true,
      onEscape: () => dismissRef.current('escape'),
      onKeyDown: (event) => isTopModal(overlay) && trapTab(event, root),
    })
    const removeGuard = guardFocus(root, () => isTopModal(overlay))
    if (!root.contains(document.activeElement) && isTopModal(overlay)) {
      ;(initialFocusRef?.current ?? root).focus({ preventScroll: true })
    }
    return () => {
      const active = document.activeElement
      heldFocusRef.current =
        focusIsLost() ||
        root.contains(active) ||
        isInOverlay(active, { layer: 'popover', openedFrom: root })
      removeGuard()
      removeHotkeys()
      removeOverlay()
    }
  }, [overlayLayer, initialFocusRef, returnPath])

  // Once the dialog is gone. Focus that already went somewhere else stays.
  useEffect(
    () => () => {
      if (heldFocusRef.current && focusIsLost()) returnFocus(returnPath)
      heldFocusRef.current = false
    },
    [returnPath],
  )

  const onScrimPress = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return
    // Keep focus where it is, or where dismissing is about to put it.
    event.preventDefault()
    if (dismissOnScrim) onDismiss('scrim')
  }

  return (
    <div
      ref={scrimRef}
      className={`modal-scrim${scrimClassName ? ` ${scrimClassName}` : ''}`}
      data-overlay={overlayLayer}
      data-layer={layer}
      role="presentation"
      onMouseDown={onScrimPress}
    >
      <div
        ref={rootRef}
        className={`modal${className ? ` ${className}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  )
}
