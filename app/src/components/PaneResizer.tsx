import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { clamp } from '../layout'
import { Tooltip } from './Tooltip'

interface PaneResizerProps {
  /** Which edge of the pane this handle sits on. */
  edge: 'left' | 'right'
  value: number
  min: number
  max: number
  label: string
  onChange: (next: number) => void
  onReset?: () => void
}

/**
 * A vertical drag handle for a sidebar. The handle lives on the pane's inner
 * edge: dragging away from the pane grows it. Keyboard arrows do the same.
 */
export function PaneResizer({
  edge,
  value,
  min,
  max,
  label,
  onChange,
  onReset,
}: PaneResizerProps) {
  const [dragging, setDragging] = useState(false)
  const startX = useRef(0)
  const startValue = useRef(value)

  useEffect(() => {
    if (!dragging) return
    const previousCursor = document.body.style.cursor
    const previousSelect = document.body.style.userSelect
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const move = (event: globalThis.PointerEvent) => {
      const delta = event.clientX - startX.current
      const direction = edge === 'right' ? 1 : -1
      onChange(clamp(startValue.current + delta * direction, min, max))
    }
    const up = () => setDragging(false)

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      document.body.style.cursor = previousCursor
      document.body.style.userSelect = previousSelect
    }
  }, [dragging, edge, min, max, onChange])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    startX.current = event.clientX
    startValue.current = value
    setDragging(true)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const direction = edge === 'right' ? 1 : -1
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault()
      const step = event.shiftKey ? 48 : 16
      const sign = event.key === 'ArrowRight' ? 1 : -1
      onChange(clamp(value + step * sign * direction, min, max))
      return
    }
    if (event.key === 'Home') {
      event.preventDefault()
      onChange(min)
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      onChange(max)
      return
    }
    if (event.key === 'Enter' && onReset) {
      event.preventDefault()
      onReset()
    }
  }

  return (
    <Tooltip content={`${label} — drag, or use arrow keys; double-click to reset`}>
      <div
        className={`pane-resizer${dragging ? ' is-dragging' : ''}`}
        role="separator"
        aria-label={label}
        aria-orientation="vertical"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
        onDoubleClick={onReset}
      />
    </Tooltip>
  )
}
