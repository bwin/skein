import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useHotkeys } from '../hotkeys'
import {
  createHoldKeys,
  createHoldPicker,
  toPosition,
  type HoldPickerOptions,
  type PickerHold,
} from './hold-picker'

export type { HoldModifier, PickerHold } from './hold-picker'

export interface UseHoldPickerOptions extends HoldPickerOptions {
  /** False while there is nothing to pick from; the keys are left alone. */
  enabled?: boolean
}

export interface HoldPicker {
  /** Pass it on as the `hotkeys` prop of the rail. Stable while unchanged. */
  hold: PickerHold
  /** End the hold; a digit or arrow starts it again. For shell chords. */
  cancel: () => void
  /** End the hold until the modifier was released. For Ctrl+Space dictation. */
  suppress: () => void
}

/** Shared by every picker on the page: the Ctrl/Alt hand-off needs one judge. */
const holdKeys = createHoldKeys()

const IDLE = { active: false, prefix: '' }

function nextFrame(run: () => void): () => void {
  const frame = requestAnimationFrame(run)
  return () => cancelAnimationFrame(frame)
}

/**
 * Hold a modifier to number a list, type a position or press the arrows,
 * release to open the typed position. See `hold-picker.ts` for the rules.
 */
export function useHoldPicker(options: UseHoldPickerOptions): HoldPicker {
  const { count, enabled = true } = options
  const latest = useRef(options)
  useLayoutEffect(() => {
    latest.current = options
  })

  const [{ active, prefix }, setHold] = useState(IDLE)
  const [picker] = useState(() =>
    createHoldPicker({
      keys: holdKeys,
      options: () => latest.current,
      publish: (next) => setHold(next.active ? next : IDLE),
      nextFrame,
    }),
  )

  useHotkeys('picker', picker.handlers, { enabled })
  useEffect(() => {
    if (enabled) return picker.cancel
  }, [enabled, picker])

  const hold = useMemo(
    () => ({ active, prefix, exactIndex: toPosition(prefix, count) }),
    [active, prefix, count],
  )
  return { hold, cancel: picker.cancel, suppress: picker.suppress }
}
