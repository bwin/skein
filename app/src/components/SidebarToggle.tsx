import { Tooltip } from './Tooltip'
import { RailToggleIcon } from './ui/icons'

export interface SidebarToggleProps {
  /** Which edge the pane sits on; fills that side of the rail glyph. */
  side: 'left' | 'right'
  open: boolean
  /**
   * Noun for the pane, e.g. "session list" or "crew pane". The visible action
   * ("show" / "hide") is derived from `open`, never passed in.
   */
  label: string
  onToggle?: () => void
  className?: string
}

/**
 * Fixed 24x24 rail toggle. Closed shows the rail as an outline; open fills the
 * pane side with the accent so the state reads at a glance. The button never
 * changes size on hover, press or state change, and a caller without a handler
 * gets a disabled control instead of a dead click.
 */
export function SidebarToggle({
  side,
  open,
  label,
  onToggle,
  className = '',
}: SidebarToggleProps) {
  const action = `${open ? 'Hide' : 'Show'} ${label}`
  return (
    <Tooltip content={action}>
      <button
        type="button"
        className={`sidebar-toggle sidebar-toggle--${side}${
          className ? ` ${className}` : ''
        }`}
        aria-pressed={open}
        aria-label={action}
        disabled={!onToggle}
        onClick={onToggle}
      >
        <RailToggleIcon side={side} />
      </button>
    </Tooltip>
  )
}

export default SidebarToggle
