import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { autosizeComposerInput } from '../composer-autosize'

const COMPACT_HEIGHT = 44
/** The 160ms of `.is-height-animating`, plus a little slack. */
const ANIMATION_TIME = 180

interface CardHeightOptions {
  expanded: boolean
  /** Changes with everything that can change the height of the open card. */
  contentKey: string
  cardRef: RefObject<HTMLElement | null>
  fullLayerRef: RefObject<HTMLElement | null>
  textareaRef: RefObject<HTMLTextAreaElement | null>
}

/** The card has a fixed height that follows its open layer, so it can animate. */
export function useCardHeight({
  expanded,
  contentKey,
  cardRef,
  fullLayerRef,
  textareaRef,
}: CardHeightOptions) {
  const [openHeight, setOpenHeight] = useState(COMPACT_HEIGHT)
  const [animating, setAnimating] = useState(false)
  const [shown, setShown] = useState(expanded)
  // In the commit that swaps the layers, not after it: the transition has to be
  // on before the height changes, and it starts from the bar's height.
  if (shown !== expanded) {
    setShown(expanded)
    setAnimating(true)
    setOpenHeight(COMPACT_HEIGHT)
  }

  const measure = useCallback(() => {
    const full = fullLayerRef.current
    const card = cardRef.current
    if (!full || !card) return
    const style = getComputedStyle(card)
    const borders =
      (parseFloat(style.borderTopWidth) || 0) +
      (parseFloat(style.borderBottomWidth) || 0)
    setOpenHeight(
      Math.max(
        COMPACT_HEIGHT,
        Math.ceil(full.getBoundingClientRect().height + borders),
      ),
    )
  }, [cardRef, fullLayerRef])

  useLayoutEffect(() => {
    if (!expanded) return
    autosizeComposerInput(textareaRef.current)
    measure()
  }, [expanded, contentKey, measure, textareaRef])

  useEffect(() => {
    if (!animating) return
    const timer = window.setTimeout(() => setAnimating(false), ANIMATION_TIME)
    return () => window.clearTimeout(timer)
  }, [animating, expanded])

  useEffect(() => {
    const full = fullLayerRef.current
    if (!expanded || !full) return
    const onResize = () => {
      autosizeComposerInput(textareaRef.current)
      measure()
    }
    const observer = new ResizeObserver(measure)
    observer.observe(full)
    window.addEventListener('resize', onResize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
    }
  }, [expanded, fullLayerRef, measure, textareaRef])

  return { height: expanded ? openHeight : COMPACT_HEIGHT, animating }
}
