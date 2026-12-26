import { useCallback, useEffect, useRef } from 'react'
import type { PointerEvent } from 'react'
import { isReturningFocus } from './overlay-registry'
import type { Popover } from './usePopover'

/** Long enough to cross the gap from the trigger to the panel. */
const CLOSE_DELAY = 180

/**
 * Opens a popover on hover and on keyboard focus of its trigger, and closes it
 * when pointer and focus have both left. Spread the results next to
 * `triggerProps` and `popoverProps`. Focus stays where it is: only
 * `openPopover('press' | 'key')` moves it into the panel.
 */
export function usePopoverHover(popover: Popover, closeDelay = CLOSE_DELAY) {
  const { open, openPopover, close, openedBy, popoverRef, triggerRef } = popover
  const timerRef = useRef(0)
  const overTriggerRef = useRef(false)
  const overPanelRef = useRef(false)
  const openedByRef = useRef(openedBy)
  useEffect(() => {
    openedByRef.current = openedBy
    // The panel is gone without a pointerleave.
    if (openedBy === null) overPanelRef.current = false
  }, [openedBy])

  const cancelClose = useCallback(() => window.clearTimeout(timerRef.current), [])
  useEffect(() => {
    if (!open) cancelClose()
    return cancelClose
  }, [open, cancelClose])

  const closeIfLeft = useCallback(() => {
    const active = document.activeElement
    const inPanel = Boolean(popoverRef.current?.contains(active))
    const onTrigger = active !== null && active === triggerRef.current
    // Resting on the trigger keeps it open, unless only the pointer opened it.
    const focused = inPanel || (onTrigger && openedByRef.current !== 'hover')
    if (!focused && !overTriggerRef.current && !overPanelRef.current) close('leave')
  }, [close, popoverRef, triggerRef])

  const scheduleClose = useCallback(() => {
    cancelClose()
    timerRef.current = window.setTimeout(closeIfLeft, closeDelay)
  }, [cancelClose, closeDelay, closeIfLeft])

  return {
    triggerHoverProps: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === 'touch') return
        overTriggerRef.current = true
        cancelClose()
        openPopover('hover')
      },
      onPointerLeave: () => {
        overTriggerRef.current = false
        scheduleClose()
      },
      onFocus: () => {
        // Focus that comes back from a closed overlay must not open this one.
        if (isReturningFocus()) return
        cancelClose()
        openPopover('focus')
      },
      onBlur: scheduleClose,
    },
    panelHoverProps: {
      onPointerEnter: () => {
        overPanelRef.current = true
        cancelClose()
      },
      onPointerLeave: () => {
        overPanelRef.current = false
        scheduleClose()
      },
      onBlur: scheduleClose,
    },
  }
}
