import { useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { EFFORT_LEVELS, type EffortLevel } from '../../../shared/effort.mjs'
import { Tooltip } from '../Tooltip'

type EffortValue = EffortLevel | ''

interface EffortStep {
  value: EffortLevel
  /** Short token exposed as `data-selected` for the tiered height rules. */
  token: string
  /** Full name for the tooltip, aria-label and live announcement. */
  full: string
}

const LEVEL_COPY: Record<EffortLevel, { token: string; full: string }> = {
  low: { token: 'lo', full: 'Low' },
  medium: { token: 'med', full: 'Medium' },
  high: { token: 'hi', full: 'High' },
  xhigh: { token: 'xhi', full: 'Xhigh' },
  max: { token: 'max', full: 'Max' },
}

/** The short value beside the bars, one word per level. */
export type EffortWords = Record<EffortLevel, string>

/** Terse words for the composer chip's tight value slot. The default. */
export const EFFORT_WORDS_TERSE: EffortWords = {
  low: 'lo',
  medium: 'med',
  high: 'hi',
  xhigh: 'xhi',
  max: 'max',
}

/** The level names as Settings writes them, where a fixed 58px slot fits them. */
export const EFFORT_WORDS_PLAIN: EffortWords = {
  low: 'low',
  medium: 'med',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max',
}

/** Five bars, one per explicit level. CLI default is the reset key. */
const STEPS: EffortStep[] = EFFORT_LEVELS.map((level) => ({
  value: level,
  token: LEVEL_COPY[level].token,
  full: LEVEL_COPY[level].full,
}))

/** The words whose widest sets the value slot when none are passed. */
const DEFAULT_SLOT_WORDS: readonly string[] = ['xhi', 'max']

/** Normalise the measured text width the same way the prototype does. */
function normaliseValueWidth(width: number): number {
  return Math.ceil((width + 0.01) * 10) / 10
}

/** What the control says about `value`: short beside the bars, full in words. */
function effortReadout(
  value: string,
  state: { pending: boolean; unknown: boolean; words: EffortWords },
): { short: string; full: string } {
  if (state.pending) return { short: '…', full: 'Checking applied effort' }
  if (state.unknown) return { short: 'n/a', full: 'Unknown effort' }
  if (value === '') return { short: 'cli', full: 'CLI default' }
  const step = STEPS.find((item) => item.value === value)
  if (!step) return { short: value, full: `Custom effort: ${value}` }
  return { short: state.words[step.value], full: step.full }
}

/**
 * The value slot reserves the widest of the slot words in the control's own
 * font. The probe is absolutely positioned, so it never contributes width.
 * No words: a fixed slot, and any measurement left behind is dropped.
 */
function useValueSlot(
  controlRef: RefObject<HTMLDivElement | null>,
  probeRef: RefObject<HTMLSpanElement | null>,
  slotKey: string,
) {
  useLayoutEffect(() => {
    const control = controlRef.current
    const probe = probeRef.current
    if (!control || !probe || slotKey === '') {
      control?.style.removeProperty('--effort-value-w')
      return
    }

    let cancelled = false
    const measure = () => {
      let widest = 0
      for (const text of slotKey.split('\n')) {
        probe.textContent = text
        widest = Math.max(widest, probe.getBoundingClientRect().width)
      }
      if (widest > 0) {
        control.style.setProperty(
          '--effort-value-w',
          `${normaliseValueWidth(widest)}px`,
        )
      }
    }
    measure()
    // Webfonts can arrive after the first layout pass; measure again once the
    // font set is ready so the slot matches the glyphs actually painted.
    void document.fonts?.ready.then(() => {
      if (!cancelled) measure()
    })
    return () => {
      cancelled = true
    }
  }, [controlRef, probeRef, slotKey])
}

export interface EffortControlProps {
  /** `''` is the CLI default; a value outside the five levels is shown as-is. */
  value: string
  /** Receives `''` for CLI default, or one of the five levels. */
  onChange: (value: EffortValue) => void
  /** Pending read: no bar is selected and the readout says `…`. */
  pending?: boolean
  /** Read failed: no bar is selected and the readout says `n/a`. */
  unknown?: boolean
  disabled?: boolean
  /**
   * Why it cannot be changed at the moment. Unlike `disabled` it keeps its
   * focus and its tab stop, and its tooltips say why.
   */
  busy?: string | null
  /**
   * Why the CLI default cannot be chosen right now (the reset key). Unlike
   * `busy` the levels still work; the key keeps its focus and says why.
   */
  defaultBlocked?: string | null
  /** Accessible group name, e.g. `Effort` or `Default effort`. */
  label?: string
  /** Extra context kept in the group label and aria-label, e.g. model caps. */
  note?: string
  /** The size: `compact` matches the composer chip; `settings` is slightly larger. */
  variant?: 'compact' | 'settings'
  /** The word on the reset key. */
  resetLabel?: string
  /** The short value beside the bars, per level. */
  words?: EffortWords
  /**
   * The words the value slot is measured from, in the control's own font: it
   * is as wide as the widest, and grows for a longer custom value. Empty: the
   * stylesheet gives the slot a fixed width and nothing is measured.
   */
  slotWords?: readonly string[]
  className?: string
}

interface EffortBarsProps {
  groupLabel: string
  selectedIndex: number
  value: string
  onChange: (value: EffortValue) => void
  held: boolean
  disabled: boolean
  busy: string | null
}

/** The five bars: a radiogroup with a roving tab stop and arrow, Home and End keys. */
function EffortBars({
  groupLabel,
  selectedIndex,
  value,
  onChange,
  held,
  disabled,
  busy,
}: EffortBarsProps) {
  const barRefs = useRef<Array<HTMLButtonElement | null>>([])

  const select = (index: number, focus = true) => {
    if (held) return
    const step = STEPS[index]
    if (!step) return
    if (focus) barRefs.current[index]?.focus()
    if (step.value !== value) onChange(step.value)
  }

  const onKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (held) return
    let next = index
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (index - 1 + STEPS.length) % STEPS.length
        break
      case 'ArrowRight':
      case 'ArrowDown':
        next = (index + 1) % STEPS.length
        break
      case 'Home':
        next = 0
        break
      case 'End':
        next = STEPS.length - 1
        break
      default:
        return
    }
    event.preventDefault()
    select(next)
  }

  return (
    <div
      className="effort-bars"
      role="radiogroup"
      aria-label={groupLabel}
      aria-orientation="horizontal"
      aria-disabled={held || undefined}
    >
      {STEPS.map((step, index) => {
        const checked = selectedIndex === index
        const tabStop = checked || (selectedIndex < 0 && index === 0)
        return (
          <Tooltip key={step.value} content={busy ? `${step.full}. ${busy}` : step.full}>
            <button
              ref={(node) => {
                barRefs.current[index] = node
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={step.full}
              tabIndex={disabled ? -1 : tabStop ? 0 : -1}
              disabled={disabled}
              aria-disabled={busy ? true : undefined}
              className={`effort-bar${checked ? ' is-selected' : ''}`}
              onClick={() => select(index)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <i aria-hidden="true" />
            </button>
          </Tooltip>
        )
      })}
    </div>
  )
}

/**
 * Compact five-bar effort picker.
 *
 * The visible key before the bars is a separate reset button, not a sixth
 * level: clicking or tabbing to `effort` (or `reset` in Settings) clears the
 * explicit level and returns to the CLI default. The five-level scale keeps
 * `role="radiogroup"` semantics. Arrow keys move the roving focus and selection;
 * Home/End jump to low/max. The reset button is its own tab stop, which keeps
 * the CLI default reachable without widening the five-bar scale.
 *
 * The compact value slot is measured from `xhi`/`max` in the control's own
 * font, so the pill stays tight while a custom value can still grow it.
 */
export function EffortControl({
  value,
  onChange,
  pending = false,
  unknown = false,
  disabled = false,
  busy = null,
  defaultBlocked = null,
  label = 'Effort',
  note,
  variant = 'compact',
  resetLabel = 'effort',
  words = EFFORT_WORDS_TERSE,
  slotWords = DEFAULT_SLOT_WORDS,
  className = '',
}: EffortControlProps) {
  const controlRef = useRef<HTMLDivElement | null>(null)
  const probeRef = useRef<HTMLSpanElement | null>(null)

  const knownIndex = STEPS.findIndex((step) => step.value === value)
  const selectedIndex = pending || unknown ? -1 : knownIndex
  const custom = !pending && !unknown && knownIndex === -1 && value !== ''
  const isCli = !pending && !unknown && value === ''
  const selectedToken =
    selectedIndex >= 0 ? STEPS[selectedIndex].token : ''

  const readout = effortReadout(value, {
    pending,
    unknown,
    words,
  })
  const held = disabled || Boolean(busy)
  const groupLabel = note ? `${label}. ${note}` : label

  const slotKey = slotWords.join('\n')
  useValueSlot(controlRef, probeRef, slotKey)

  const selectCli = () => {
    if (held || defaultBlocked) return
    if (value !== '') onChange('')
  }

  const wrapperClass = [
    'effort-control',
    `effort-control--${variant}`,
    'effort-control--tiered',
    variant === 'compact' ? 'effort-control--max-tall' : '',
    variant === 'compact' ? 'effort-control--hover-tier' : '',
    held ? 'is-disabled' : '',
    isCli ? 'is-cli' : '',
    custom ? 'is-custom' : '',
    pending ? 'is-pending' : '',
    pending || unknown ? 'is-unresolved' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      ref={controlRef}
      className={wrapperClass}
      data-selected={selectedToken}
      aria-busy={pending ? 'true' : undefined}
    >
      <Tooltip
        content={
          busy ||
          defaultBlocked ||
          `${label}: reset to CLI default (no explicit level)`
        }
      >
        <button
          type="button"
          className="effort-key"
          disabled={disabled}
          aria-disabled={busy || defaultBlocked ? true : undefined}
          aria-label={`${label}: reset to CLI default`}
          onClick={selectCli}
        >
          {resetLabel}
        </button>
      </Tooltip>
      <EffortBars
        groupLabel={groupLabel}
        selectedIndex={selectedIndex}
        value={value}
        onChange={onChange}
        held={held}
        disabled={disabled}
        busy={busy}
      />
      <Tooltip content={readout.full}>
        <span
          className={`effort-value${custom || unknown ? ' is-warn' : ''}`}
          aria-live="polite"
          aria-atomic="true"
        >
          <span aria-hidden="true">{readout.short}</span>
          <span className="effort-sr">{readout.full}</span>
        </span>
      </Tooltip>
      {slotKey !== '' ? (
        <span ref={probeRef} className="effort-probe" aria-hidden="true">
          {slotWords[0]}
        </span>
      ) : null}
    </div>
  )
}
