import { useCallback } from 'react'
import type { KeyboardEvent, RefObject } from 'react'

export type RovingTarget = 'first' | 'last' | 'selected'

/**
 * The index a navigation key moves to, wrapping at both ends; null for every
 * other key. `current` is -1 when nothing is active. Also usable on its own for
 * a list that keeps focus in an input and marks the active row itself.
 */
export function rovingIndex(
  key: string,
  current: number,
  count: number,
): number | null {
  if (count <= 0) return null
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  if (key === 'ArrowDown') return (current + 1) % count
  if (key === 'ArrowUp') return current <= 0 ? count - 1 : current - 1
  return null
}

export interface RovingListOptions {
  listRef: RefObject<HTMLElement | null>
  /** The rows that can be active, e.g. `[role="menuitem"]:not(:disabled)`. */
  itemSelector: string
  /** Tab leaves the list: close it here. The browser's own move is prevented. */
  onTab: () => void
}

/**
 * Keyboard movement for a menu or listbox whose rows are focused one at a time
 * (rows have `tabIndex={-1}`). Enter and Space stay with the row's button.
 */
export function useRovingList({ listRef, itemSelector, onTab }: RovingListOptions) {
  const items = useCallback(
    () =>
      Array.from(listRef.current?.querySelectorAll<HTMLElement>(itemSelector) ?? []),
    [itemSelector, listRef],
  )

  /** `selected` falls back to the first row. Pass it as a popover's focus pick. */
  const item = useCallback(
    (target: RovingTarget): HTMLElement | undefined => {
      const all = items()
      if (target === 'last') return all.at(-1)
      const selected =
        target === 'selected'
          ? all.find((row) => row.getAttribute('aria-selected') === 'true')
          : undefined
      return selected ?? all[0]
    },
    [items],
  )

  const onKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (event.key === 'Tab') {
        event.preventDefault()
        onTab()
        return
      }
      const all = items()
      const current = all.indexOf(document.activeElement as HTMLElement)
      const next = rovingIndex(event.key, current, all.length)
      if (next === null) return
      event.preventDefault()
      all[next].focus({ preventScroll: true })
    },
    [items, onTab],
  )

  return { onKeyDown, item }
}
