import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { anchorCollapsedBlock } from '../collapse-anchor'

export interface AnchoredDisclosureOptions {
  /** Initial state when the disclosure is uncontrolled. Default closed. */
  defaultOpen?: boolean
  /** Controlled state. When given, the owner decides through `onOpenChange`. */
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export interface AnchoredDisclosure<T extends HTMLElement> {
  open: boolean
  /**
   * True from the first open on. Render the body while `mounted` and hide it
   * with `bodyProps.hidden`: state inside the body survives a close (decision
   * 24: mount on first open, then hide).
   */
  mounted: boolean
  setOpen: (next: boolean) => void
  toggle: () => void
  /** Attach to the block whose top is kept at its sticky anchor on collapse. */
  anchorRef: RefObject<T>
  bodyId: string
  /** Spread on the body element: its `id` and `hidden`. */
  bodyProps: { id: string; hidden: boolean }
}

/**
 * The open state, the pending-anchor flag and the layout effect that every
 * collapsible transcript block used to copy: Handback, ThinkingBlock,
 * AssistantHalfTurn, ToolGroup, ToolRow and the TaskCard branch toggle.
 *
 * Collapsing removes height below the head. If the reader was scrolled into the
 * block, `anchorCollapsedBlock` pulls the block's top back below the open
 * ancestor headers, in the same layout phase as the DOM update.
 *
 * A change made by the owner of a controlled `open` is not anchored; only a
 * change made through `setOpen` or `toggle` is.
 */
export function useAnchoredDisclosure<T extends HTMLElement = HTMLElement>(
  options: AnchoredDisclosureOptions = {},
): AnchoredDisclosure<T> {
  const { defaultOpen = false, open: controlled, onOpenChange } = options
  const [inner, setInner] = useState(defaultOpen)
  const open = controlled ?? inner
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)

  const anchorRef = useRef<T>(null)
  const pendingAnchorRef = useRef(false)
  const openRef = useRef(open)
  const onChangeRef = useRef(onOpenChange)
  const bodyId = useId()

  useLayoutEffect(() => {
    openRef.current = open
    onChangeRef.current = onOpenChange
  })

  useLayoutEffect(() => {
    if (!pendingAnchorRef.current) return
    pendingAnchorRef.current = false
    anchorCollapsedBlock(anchorRef.current)
  }, [open])

  const setOpen = useCallback(
    (next: boolean) => {
      if (next === openRef.current) return
      if (!next) pendingAnchorRef.current = true
      if (controlled === undefined) setInner(next)
      onChangeRef.current?.(next)
    },
    [controlled],
  )
  const toggle = useCallback(() => setOpen(!openRef.current), [setOpen])

  return {
    open,
    mounted: open || opened,
    setOpen,
    toggle,
    anchorRef,
    bodyId,
    bodyProps: { id: bodyId, hidden: !open },
  }
}
