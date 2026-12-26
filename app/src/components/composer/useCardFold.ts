import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FocusEvent, PointerEvent as ReactPointerEvent, RefObject } from 'react'
import { isInOverlay, isPointerInOverlay } from '../../ui/overlay-registry'
import { useOutsidePress } from '../../ui/useOutsidePress'

/** A press in the card keeps it open for this long, even if focus drops. */
const PRESS_WINDOW = 300

interface CardFoldOptions {
  defaultExpanded: boolean
  /** False while folding would hide something that is still going on. */
  canFold: boolean
  cardRef: RefObject<HTMLElement | null>
  compactLayerRef: RefObject<HTMLElement | null>
  fullLayerRef: RefObject<HTMLElement | null>
  textareaRef: RefObject<HTMLTextAreaElement | null>
}

/**
 * Folds the card to its bar and opens it again. Focus moves from the bar to the
 * prompt in the same commit that swaps the two layers, before the bar turns
 * inert: there is no moment in which focus is on neither of them.
 */
export function useCardFold({
  defaultExpanded,
  canFold,
  cardRef,
  compactLayerRef,
  fullLayerRef,
  textareaRef,
}: CardFoldOptions) {
  const [expanded, setExpanded] = useState(defaultExpanded)
  const expandedRef = useRef(defaultExpanded)
  /** What the DOM shows; behind `expandedRef` until React has committed. */
  const shownRef = useRef(defaultExpanded)
  const wantsFocusRef = useRef(false)
  const canFoldRef = useRef(canFold)
  const pressedRef = useRef(false)
  const pressTimerRef = useRef(0)
  const blurTimerRef = useRef(0)
  canFoldRef.current = canFold

  const focusPrompt = useCallback(() => {
    textareaRef.current?.focus({ preventScroll: true })
  }, [textareaRef])

  const expand = useCallback(
    (focusInput: boolean) => {
      expandedRef.current = true
      setExpanded(true)
      if (!focusInput) return
      if (shownRef.current) focusPrompt()
      else wantsFocusRef.current = true
    },
    [focusPrompt],
  )

  const fold = useCallback((): boolean => {
    if (!expandedRef.current || !canFoldRef.current) return false
    expandedRef.current = false
    wantsFocusRef.current = false
    setExpanded(false)
    return true
  }, [])

  useLayoutEffect(() => {
    shownRef.current = expanded
    fullLayerRef.current?.toggleAttribute('inert', !expanded)
    if (expanded && wantsFocusRef.current) focusPrompt()
    wantsFocusRef.current = false
    compactLayerRef.current?.toggleAttribute('inert', expanded)
  }, [expanded, compactLayerRef, focusPrompt, fullLayerRef])

  /** In the card, or in a menu or popover that was opened from it. */
  const ownOverlay = useCallback(
    () => ({ layer: 'popover' as const, openedFrom: cardRef.current }),
    [cardRef],
  )
  const belongs = useCallback(
    (node: EventTarget | null) =>
      (node instanceof Node && Boolean(cardRef.current?.contains(node))) ||
      isInOverlay(node, ownOverlay()),
    [cardRef, ownOverlay],
  )

  useOutsidePress(expanded, belongs, fold)

  useEffect(
    () => () => {
      window.clearTimeout(blurTimerRef.current)
      window.clearTimeout(pressTimerRef.current)
    },
    [],
  )

  /** Events of a portalled menu or popover bubble here too; those are not ours. */
  const fromCard = (target: EventTarget) => cardRef.current?.contains(target as Node)
  const onRing = (target: EventTarget) =>
    target instanceof Element && target.closest('.context-status') !== null

  const onFocus = ({ target }: FocusEvent<HTMLElement>) => {
    if (expandedRef.current || !fromCard(target) || onRing(target)) return
    expand(Boolean(compactLayerRef.current?.contains(target)))
  }

  const onBlur = (event: FocusEvent<HTMLElement>) => {
    if (belongs(event.relatedTarget)) return
    // A prompt that is disabled (starting, stopping) drops the focus; the user did
    // not leave. usePromptCaret gives it back when the prompt is enabled again.
    if (event.target === textareaRef.current && textareaRef.current.disabled) return
    window.clearTimeout(blurTimerRef.current)
    blurTimerRef.current = window.setTimeout(() => {
      if (belongs(document.activeElement)) return
      // Over its popover the pointer is still at the composer, whatever has focus.
      if (isPointerInOverlay(ownOverlay())) return
      if (pressedRef.current) {
        pressedRef.current = false
        // Only a focus that dropped is brought back, never one that went elsewhere.
        if (!document.activeElement || document.activeElement === document.body) focusPrompt()
        return
      }
      fold()
    }, 0)
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.target as Element
    if (!fromCard(target) || onRing(target)) return
    pressedRef.current = true
    window.clearTimeout(pressTimerRef.current)
    pressTimerRef.current = window.setTimeout(() => {
      pressedRef.current = false
    }, PRESS_WINDOW)
    // A press on the bar or on an empty spot goes to the prompt.
    const control = 'button, input, select, textarea, a, .effort-bars, .split-button'
    if (expandedRef.current && target.closest(control)) return
    event.preventDefault()
    expand(true)
  }

  /** Escape in the prompt. Returns false when the key is not ours to take. */
  const foldFromPrompt = (): boolean => {
    if (!expandedRef.current || !canFoldRef.current) return false
    // Focus leaves the layer before it turns inert, and the press that may have
    // come just before must not bring it back.
    pressedRef.current = false
    textareaRef.current?.blur()
    return fold()
  }

  return { expanded, expand, foldFromPrompt, cardEvents: { onFocus, onBlur, onPointerDown } }
}
