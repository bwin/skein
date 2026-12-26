import { useCallback, useEffect, useState } from 'react'
import { clamp } from './components/minimap/math'
import { layoutKey, readItem, writeItem } from './storage'

function numberOrNull(raw: string | null): number | null {
  if (raw === null) return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

function readNumber(key: string, fallback: number, min: number, max: number): number {
  const value = numberOrNull(readItem(layoutKey(key)))
  return value === null ? fallback : clamp(value, min, max)
}

function readBoolean(key: string, fallback: boolean): boolean {
  const raw = readItem(layoutKey(key))
  return raw === null ? fallback : raw === 'true'
}

function write(key: string, value: string) {
  // A failed write is fine: the in-memory value still works.
  writeItem(layoutKey(key), value)
}

/** A pixel width persisted to localStorage and clamped to sane bounds. */
export function useStoredWidth(
  key: string,
  fallback: number,
  min: number,
  max: number,
): [number, (next: number) => void, () => void] {
  const [width, setWidth] = useState(() => readNumber(key, fallback, min, max))

  useEffect(() => {
    setWidth((current) => clamp(current, min, max))
  }, [min, max])

  useEffect(() => {
    write(key, String(width))
  }, [key, width])

  const set = useCallback(
    (next: number) => setWidth(clamp(Math.round(next), min, max)),
    [min, max],
  )
  const reset = useCallback(() => setWidth(fallback), [fallback])

  return [width, set, reset]
}

/** A boolean persisted to localStorage (rail open/closed, crew open/closed). */
export function useStoredFlag(
  key: string,
  fallback: boolean,
): [boolean, (next: boolean | ((current: boolean) => boolean)) => void] {
  const [value, setValue] = useState(() => readBoolean(key, fallback))

  useEffect(() => {
    write(key, String(value))
  }, [key, value])

  const set = useCallback((next: boolean | ((current: boolean) => boolean)) => {
    setValue((current) =>
      typeof next === 'function' ? next(current) : next,
    )
  }, [])

  return [value, set]
}

export { clamp }
