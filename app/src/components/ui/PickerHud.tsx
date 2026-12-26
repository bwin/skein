interface PickerStripProps {
  /** The held modifier as printed on the keyboard, shown until a digit is typed. */
  label: string
  /** The digits typed so far. */
  prefix: string
  /** What releasing the modifier opens, e.g. `session 12`; null for nothing yet. */
  target: string | null
}

/** The strip of a hold-modifier picker. It sits at the end of the numbered list. */
export function PickerStrip({ label, prefix, target }: PickerStripProps) {
  return (
    <div className="ui-picker-strip" role="status" aria-live="polite">
      <span className="ui-picker-prefix" aria-hidden="true">
        {prefix || label}
      </span>
      <span className="ui-picker-text">
        {target ?? 'press 1–… then release'}
      </span>
      <span className="ui-picker-esc" aria-hidden="true">
        esc
      </span>
    </div>
  )
}

interface PickerBadgeProps {
  /** The 1-based position to type. */
  position: number
  /** The typed digits are exactly this position. */
  exact?: boolean
}

/**
 * The number on a row while the modifier is held. Out of flow in the row's top
 * right corner; the row must be positioned.
 */
export function PickerBadge({ position, exact = false }: PickerBadgeProps) {
  return (
    <span className="ui-picker-badge" data-exact={exact} aria-hidden="true">
      {position}
    </span>
  )
}
