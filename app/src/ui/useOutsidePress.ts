import { useLayoutEffect, useRef } from 'react'

/**
 * Calls `onPress` for a pointer press that `isInside` does not claim. It runs
 * before any handler of the pressed element, and before the press moves focus.
 */
export function useOutsidePress(
  enabled: boolean,
  isInside: (target: Node) => boolean,
  onPress: () => void,
): void {
  const latest = useRef({ isInside, onPress })
  useLayoutEffect(() => {
    latest.current = { isInside, onPress }
  })
  useLayoutEffect(() => {
    if (!enabled) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!latest.current.isInside(target)) latest.current.onPress()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => document.removeEventListener('pointerdown', onPointerDown, true)
  }, [enabled])
}
