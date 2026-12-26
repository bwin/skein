import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent, RefObject } from 'react'
import { registerHotkeys } from '../hotkeys'
import { focusIsLost, tabbableIn } from './focusable'
import { placeOverlay, VIEWPORT_MARGIN } from './overlay-placement'
import type { OverlayAlign, OverlaySide, Placement } from './overlay-placement'
import { hasPinnedPopover, registerOverlay, returnFocus } from './overlay-registry'
import { useOutsidePress } from './useOutsidePress'

/**
 * Why a popover is open. `press` and `key` pin it: it takes focus and stays
 * until it is dismissed. `hover` and `focus` are transient: it never takes
 * focus, and a pinned popover elsewhere keeps its place.
 */
export type PopoverReason = 'press' | 'key' | 'hover' | 'focus'

export type PopoverCloseReason =
  | 'escape'
  /** A press outside the popover, its trigger and `boundaryRef`. */
  | 'outside'
  /** Tab moved past the last or before the first control. */
  | 'tab'
  | 'toggle'
  | 'select'
  /** Pointer and focus left a transient popover. */
  | 'leave'
  /** Another popover or a modal opened. */
  | 'displaced'
  /** The trigger is hidden or scrolled out of the viewport. */
  | 'detached'

export type FocusPick = (root: HTMLElement) => HTMLElement | null | undefined

export interface PopoverOptions {
  /** Preferred side; it flips when there is no room. */
  side: OverlaySide
  align: OverlayAlign
  /** Distance to the trigger in px. Defaults to 0. */
  gap?: number
  /** `align: 'start'` only: use the trigger's right edge when the left overflows. */
  flipAlign?: boolean
  /** Panel width in px, limited to the viewport. Omit it to let the CSS decide. */
  width?: number
  /** A press in here is not an outside press, e.g. the rest of a split button. */
  boundaryRef?: RefObject<HTMLElement | null>
  /** What takes focus when it is pinned open. Defaults to the panel itself. */
  initialFocus?: FocusPick
  onClose?: (reason: PopoverCloseReason) => void
}

const isTransient = (reason: PopoverReason | null) =>
  reason === 'hover' || reason === 'focus'

function measure(
  trigger: HTMLElement,
  root: HTMLElement,
  options: PopoverOptions,
): Placement | null {
  const anchor = trigger.getBoundingClientRect()
  const viewport = { width: window.innerWidth, height: window.innerHeight }
  const hidden = trigger.getClientRects().length === 0
  if (hidden || anchor.bottom < 0 || anchor.top > viewport.height) return null
  // The panel may already be limited to the viewport; take its full content
  // height plus borders, then apply the same limit.
  const borders = root.offsetHeight - root.clientHeight
  const size = {
    width: root.offsetWidth,
    height: Math.min(
      root.scrollHeight + borders,
      Math.max(0, viewport.height - VIEWPORT_MARGIN * 2),
    ),
  }
  return placeOverlay({ ...options, anchor, size, viewport })
}

function panelStyle(width: number | undefined, placed: Placement | null): CSSProperties {
  const edges = VIEWPORT_MARGIN * 2
  return {
    position: 'fixed',
    left: placed?.left ?? 0,
    top: placed?.top ?? 0,
    width: width === undefined ? undefined : `min(${width}px, calc(100vw - ${edges}px))`,
    maxHeight: `calc(100vh - ${edges}px)`,
    visibility: placed ? 'visible' : 'hidden',
  }
}

/** Keeps the panel next to its trigger for as long as it is open. */
function usePlacement(
  open: boolean,
  triggerRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  options: RefObject<PopoverOptions>,
  onDetached: () => void,
) {
  const [placed, setPlaced] = useState<Placement | null>(null)

  const update = useCallback(() => {
    const trigger = triggerRef.current
    const root = popoverRef.current
    if (!trigger || !root || !options.current) return
    const next = measure(trigger, root, options.current)
    if (!next) {
      onDetached()
      return
    }
    setPlaced((current) =>
      current &&
      current.left === next.left &&
      current.top === next.top &&
      current.side === next.side
        ? current
        : next,
    )
  }, [onDetached, options, popoverRef, triggerRef])

  useLayoutEffect(() => {
    if (!open) return
    update()
    const observer = new ResizeObserver(update)
    if (triggerRef.current) observer.observe(triggerRef.current)
    if (popoverRef.current) observer.observe(popoverRef.current)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    window.visualViewport?.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
      window.visualViewport?.removeEventListener('resize', update)
      setPlaced(null)
    }
  }, [open, popoverRef, triggerRef, update])

  return { placed, update }
}

/** Lists it as an open overlay and closes it on Escape and outside presses. */
function useDismissal(
  open: boolean,
  close: (reason: PopoverCloseReason) => void,
  reasonRef: RefObject<PopoverReason | null>,
  triggerRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  options: PopoverOptions,
) {
  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const root = popoverRef.current
    const removeOverlay = registerOverlay({
      layer: 'popover',
      root: () => root,
      opener: () => trigger,
      transient: () => isTransient(reasonRef.current),
      displace: () => close('displaced'),
    })
    const removeHotkeys = registerHotkeys({
      layer: 'popover',
      onEscape: () => close('escape'),
    })
    return () => {
      removeOverlay()
      removeHotkeys()
      // Only when the owner unmounts: the panel is still in the document then.
      // If the trigger goes too, Tab at least continues from where it was and
      // not from the end of the body.
      if (root?.contains(document.activeElement)) returnFocus([trigger])
    }
  }, [open, close, reasonRef, triggerRef, popoverRef])

  const isInside = (target: Node) =>
    [popoverRef, triggerRef, options.boundaryRef].some((ref) =>
      ref?.current?.contains(target),
    )
  useOutsidePress(open, isInside, () => close('outside'))
}

/**
 * State and behaviour of one popover: placement, dismissal, focus. The caller
 * renders the trigger and, while `open`, a portal to the body with the panel:
 *
 *   <button {...popover.triggerProps} onClick={() => popover.toggle('press')}>
 *   {popover.open ? createPortal(<div {...popover.popoverProps}>…</div>, document.body) : null}
 *
 * The trigger is never remounted. Focus goes back to it whenever the popover
 * closes while focus is inside, whatever the reason.
 */
export function usePopover(options: PopoverOptions) {
  const [openedBy, setOpenedBy] = useState<PopoverReason | null>(null)
  const open = openedBy !== null
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const optionsRef = useRef(options)
  const reasonRef = useRef<PopoverReason | null>(null)
  const focusPickRef = useRef<FocusPick | null>(null)
  const returnFrameRef = useRef(0)
  useLayoutEffect(() => {
    optionsRef.current = options
  })

  const close = useCallback(
    (reason: PopoverCloseReason, { keepFocus = false } = {}) => {
      if (reasonRef.current === null) return
      reasonRef.current = null
      focusPickRef.current = null
      if (!keepFocus && popoverRef.current?.contains(document.activeElement)) {
        const back = () => returnFocus([triggerRef.current])
        // The press that closes it moves focus after this event. Wait for that,
        // and only step in if the press landed on nothing focusable.
        if (reason === 'outside') {
          returnFrameRef.current = requestAnimationFrame(() => {
            if (focusIsLost()) back()
          })
        } else back()
      }
      setOpenedBy(null)
      optionsRef.current.onClose?.(reason)
    },
    [],
  )
  const onDetached = useCallback(() => close('detached'), [close])
  const { placed, update } = usePlacement(
    open,
    triggerRef,
    popoverRef,
    optionsRef,
    onDetached,
  )

  const takeFocus = useCallback(() => {
    const root = popoverRef.current
    const pick = focusPickRef.current
    if (!root || !pick) return
    focusPickRef.current = null
    ;(pick(root) ?? root).focus({ preventScroll: true })
  }, [])

  const openPopover = useCallback(
    (reason: PopoverReason, { focus }: { focus?: FocusPick } = {}) => {
      if (isTransient(reason)) {
        if (reasonRef.current !== null || hasPinnedPopover()) return
      } else {
        focusPickRef.current =
          focus ?? optionsRef.current.initialFocus ?? ((root) => root)
      }
      cancelAnimationFrame(returnFrameRef.current)
      reasonRef.current = reason
      setOpenedBy(reason)
      // Already open and placed: nothing re-renders, so move focus now.
      if (popoverRef.current?.style.visibility === 'visible') takeFocus()
    },
    [takeFocus],
  )

  const toggle = useCallback(
    (reason: 'press' | 'key', request?: { focus?: FocusPick }) => {
      if (reasonRef.current === null) openPopover(reason, request)
      else close('toggle')
    },
    [close, openPopover],
  )

  useDismissal(open, close, reasonRef, triggerRef, popoverRef, options)

  // Measured while hidden; focus can only land once the panel is visible.
  useLayoutEffect(() => {
    if (placed) takeFocus()
  }, [placed, takeFocus])

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'Tab') return
      // The panel sits at the end of the body, so Tab must not run on from here.
      const root = event.currentTarget
      const stops = tabbableIn(root)
      const edge = event.shiftKey ? stops[0] : stops.at(-1)
      const active = document.activeElement
      if (edge && active !== edge && !(event.shiftKey && active === root)) return
      event.preventDefault()
      close('tab')
    },
    [close],
  )

  return {
    open,
    /** Why it is open; null while closed. */
    openedBy,
    /** Side it was placed on; null until it is measured. */
    side: placed?.side ?? null,
    openPopover,
    close,
    toggle,
    /** Re-place it after the trigger moved without a resize or scroll. */
    update,
    triggerRef,
    popoverRef,
    triggerProps: {
      ref: triggerRef,
      'aria-expanded': open,
      'aria-controls': open ? id : undefined,
    },
    popoverProps: {
      ref: popoverRef,
      id,
      tabIndex: -1,
      'data-overlay': 'popover',
      style: panelStyle(options.width, placed),
      onKeyDown,
    },
  }
}

export type Popover = ReturnType<typeof usePopover>
