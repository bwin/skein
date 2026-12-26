import {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type {
  FocusEvent,
  PointerEvent as ReactPointerEvent,
  ReactElement,
  ReactNode,
  Ref,
  RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { observeKeys } from '../hotkeys'
import { placeOverlay } from '../ui/overlay-placement'
import { useTooltipHost } from '../ui/useTooltipHost'

type TooltipPlacement = 'top' | 'bottom'

export interface TooltipProps {
  /** Supplementary text. Empty or null renders the child untouched. */
  content: ReactNode
  /** The single control or label the tooltip describes. */
  children: ReactElement
  /**
   * Keep the bubble open without hover or focus, e.g. while a status phase
   * lasts. It stays fixed/portalled and never changes layout; pointer and
   * focus still work, they just are not required. Defaults to false.
   */
  persistent?: boolean
  /**
   * Optional live-region politeness for a persistent status bubble. Omitted by
   * default so ordinary tooltips announce via description only.
   */
  ariaLive?: 'off' | 'polite' | 'assertive'
  /**
   * Whose hover and focus open it. `focusable-parent` is for text or a dot
   * inside a button: the nearest focusable ancestor opens and is described by
   * the tooltip, the bubble stays at the child. Without such an ancestor it
   * falls back to the child. Defaults to `child`.
   */
  attachTo?: 'child' | 'focusable-parent'
}

interface BubblePosition {
  left: number
  top: number
  side: TooltipPlacement
}

const ANCHOR_GAP = 8
/** Hover delay in ms. Keyboard focus opens immediately. */
const HOVER_DELAY = 380

/**
 * Only one supplementary tooltip may be open at a time. Focus opens a tooltip
 * immediately; moving the pointer onto a different control must close the
 * focused one instead of stacking two overlays.
 */
let closeOpenTooltip: (() => void) | null = null

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === 'function') ref(value)
  else if (ref && typeof ref === 'object') {
    ;(ref as { current: T | null }).current = value
  }
}

/** Fixed position of the bubble next to its anchor, kept up to date while open. */
function useBubblePosition(
  visible: boolean,
  anchorRef: RefObject<HTMLElement | null>,
  bubbleRef: RefObject<HTMLElement | null>,
  content: ReactNode,
) {
  const [position, setPosition] = useState<BubblePosition | null>(null)

  const place = useCallback(() => {
    const anchor = anchorRef.current
    const bubble = bubbleRef.current
    if (!anchor || !bubble) return
    const { left, top, side } = placeOverlay({
      anchor: anchor.getBoundingClientRect(),
      size: { width: bubble.offsetWidth, height: bubble.offsetHeight },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      side: 'above',
      align: 'center',
      gap: ANCHOR_GAP,
      flip: 'more-room',
    })
    const next = { left, top, side: side === 'above' ? 'top' : 'bottom' } as const
    setPosition((current) =>
      current &&
      current.left === left &&
      current.top === top &&
      current.side === next.side
        ? current
        : next,
    )
  }, [anchorRef, bubbleRef])

  useLayoutEffect(() => {
    if (!visible) return
    place()
    const frame = window.requestAnimationFrame(place)
    const onMove = () => place()
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    window.visualViewport?.addEventListener('resize', onMove)
    window.visualViewport?.addEventListener('scroll', onMove)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
      window.visualViewport?.removeEventListener('resize', onMove)
      window.visualViewport?.removeEventListener('scroll', onMove)
    }
  }, [visible, place, content])

  return [position, setPosition] as const
}

/**
 * One shared supplementary tooltip for every icon, truncated label, status dot
 * and menu row in the app, mock gallery and storybook.
 *
 * The bubble is portalled to `document.body` with fixed positioning, so opening
 * it can never change the anchor, row, panel or scroll geometry. It opens on
 * hover after a short delay and on keyboard focus immediately, and closes on
 * pointer leave, blur, Escape or a pointer press. Placement flips above/below
 * and clamps to an 8px viewport margin.
 *
 * The accessible name always stays on the child (`aria-label` or visible text).
 * The tooltip is supplementary and is referenced with `aria-describedby`; an
 * `aria-hidden` decoration is not given a description, because it has no
 * accessible name to describe.
 *
 * `persistent` keeps the same bubble open for the lifetime of a state instead
 * of requiring hover/focus; it is still portalled and never reflows.
 *
 * Text or a dot inside a button cannot take focus: use
 * `attachTo="focusable-parent"`, so the button opens its tooltip.
 */
export function Tooltip({
  content,
  children,
  persistent = false,
  ariaLive,
  attachTo = 'child',
}: TooltipProps) {
  const rawId = useId()
  const descriptionId = `tooltip-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const anchorRef = useRef<HTMLElement | null>(null)
  const bubbleRef = useRef<HTMLDivElement | null>(null)
  const timerRef = useRef<number | null>(null)
  const suppressFocusRef = useRef(false)
  const persistentRef = useRef(persistent)
  persistentRef.current = persistent
  const [open, setOpen] = useState(false)
  const hasContent =
    content !== null &&
    content !== undefined &&
    !(typeof content === 'string' && content.trim() === '')
  const visible = hasContent && (persistent || open)
  const [position, setPosition] = useBubblePosition(
    visible,
    anchorRef,
    bubbleRef,
    content,
  )

  const clearTimer = useCallback(() => {
    if (timerRef.current === null) return
    window.clearTimeout(timerRef.current)
    timerRef.current = null
  }, [])

  const close = useCallback(() => {
    clearTimer()
    setOpen(false)
    // A persistent bubble ignores the close so a status phase is never
    // dismissed by pointer leave, blur or another tooltip opening.
    if (!persistentRef.current) setPosition(null)
    if (closeOpenTooltip === close) closeOpenTooltip = null
  }, [clearTimer, setPosition])

  const show = useCallback(() => {
    clearTimer()
    if (!hasContent) return
    if (closeOpenTooltip && closeOpenTooltip !== close) closeOpenTooltip()
    closeOpenTooltip = close
    setOpen(true)
  }, [clearTimer, hasContent, close])

  const scheduleOpen = useCallback(() => {
    if (!hasContent) return
    clearTimer()
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      if (closeOpenTooltip && closeOpenTooltip !== close) closeOpenTooltip()
      closeOpenTooltip = close
      setOpen(true)
    }, HOVER_DELAY)
  }, [clearTimer, hasContent, close])

  // Escape only dismisses the hint; the key still reaches whoever it is for.
  useEffect(() => {
    if (!visible) return
    return observeKeys({
      onKeyDown: (event) => {
        if (event.key === 'Escape') close()
      },
      onBlur: close,
    })
  }, [visible, close])

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      if (closeOpenTooltip === close) closeOpenTooltip = null
    },
    [close],
  )

  const hostRef = useTooltipHost({
    enabled: attachTo === 'focusable-parent' && hasContent,
    anchorRef,
    descriptionId: visible ? descriptionId : null,
    scheduleOpen,
    show,
    close,
  })

  const child = Children.only(children)
  if (!isValidElement(child)) return children
  const childProps = child.props as Record<string, unknown>
  if (!hasContent) return child

  const existingDescription =
    typeof childProps['aria-describedby'] === 'string'
      ? childProps['aria-describedby'].trim()
      : ''
  const describedBy = [
    existingDescription,
    visible && !hostRef.current && childProps['aria-hidden'] !== true
      ? descriptionId
      : '',
  ]
    .filter(Boolean)
    .join(' ')

  const call = (name: string, event: unknown) => {
    const handler = childProps[name]
    if (typeof handler === 'function') handler(event)
  }

  const onPointerEnter = (event: ReactPointerEvent) => {
    call('onPointerEnter', event)
    if (hostRef.current || event.pointerType === 'touch') return
    scheduleOpen()
  }

  const onPointerLeave = (event: ReactPointerEvent) => {
    call('onPointerLeave', event)
    if (!hostRef.current) close()
  }

  const onPointerDown = (event: ReactPointerEvent) => {
    call('onPointerDown', event)
    suppressFocusRef.current = true
    close()
    window.setTimeout(() => {
      suppressFocusRef.current = false
    }, 0)
  }

  const onFocus = (event: FocusEvent) => {
    call('onFocus', event)
    if (suppressFocusRef.current) return
    show()
  }

  const onBlur = (event: FocusEvent) => {
    call('onBlur', event)
    close()
  }

  const enhanced = cloneElement(child as ReactElement<Record<string, unknown>>, {
    'aria-describedby': describedBy || undefined,
    ref: (node: HTMLElement | null) => {
      anchorRef.current = node
      assignRef((child as unknown as { ref?: Ref<HTMLElement> }).ref, node)
    },
    onPointerEnter,
    onPointerLeave,
    onPointerDown,
    onFocus,
    onBlur,
  })

  return (
    <>
      {enhanced}
      {visible
        ? createPortal(
            <div
              ref={bubbleRef}
              id={descriptionId}
              role="tooltip"
              aria-live={ariaLive}
              className="tooltip"
              data-placement={position?.side ?? 'top'}
              data-persistent={persistent ? 'true' : undefined}
              style={{
                left: position?.left ?? 0,
                top: position?.top ?? 0,
                visibility: position ? 'visible' : 'hidden',
              }}
            >
              {content}
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

export default Tooltip
