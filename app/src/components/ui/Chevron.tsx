import { ChevronMarkIcon } from './icons'

/**
 * The one disclosure mark (G2 C-chevrons): a 10px down chevron that turns up
 * when open. The variant names the host, not a look: it only keeps the host's
 * colour and position (`ui-chevron--<variant>` in chevron.css).
 *
 * - `block`: end of a transcript block head
 * - `thinking`, `compaction`: start of the thinking head, of the seam summary
 * - `agent`: the header agent menu trigger
 * - `queue`: the queue summary toggle
 * - `split`: the split button's menu trigger
 *
 * The state is a prop (`open`), not a parent selector, so the chevron works in
 * any host. It never changes the host's box.
 */
export type ChevronVariant = 'block' | 'thinking' | 'compaction' | 'agent' | 'queue' | 'split'

export interface ChevronProps {
  variant?: ChevronVariant
  open?: boolean
  className?: string
}

export function Chevron({
  variant = 'block',
  open = false,
  className,
}: ChevronProps) {
  const classes = `ui-chevron ui-chevron--${variant}${className ? ` ${className}` : ''}`
  return (
    <span className={classes} data-open={open ? 'true' : 'false'} aria-hidden="true">
      <ChevronMarkIcon />
    </span>
  )
}
