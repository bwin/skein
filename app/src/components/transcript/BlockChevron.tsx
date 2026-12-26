import { Chevron } from '../ui/Chevron'
import { Tooltip } from '../Tooltip'

/**
 * The chevron at the end of a transcript block head. `hint` is for a head whose
 * other parts have tooltips of their own, so the chevron says what a click does.
 */
export function BlockChevron({ open, hint }: { open: boolean; hint?: string }) {
  const chevron = <Chevron variant="block" open={open} className="block-chev" />
  if (!hint) return chevron
  return (
    <Tooltip content={hint} attachTo="focusable-parent">
      <span className="block-chev-slot" aria-hidden="true">
        {chevron}
      </span>
    </Tooltip>
  )
}
