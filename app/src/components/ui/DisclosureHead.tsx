import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Chevron, type ChevronVariant } from './Chevron'

export interface DisclosureHeadProps
  extends Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    'onClick' | 'children' | 'type'
  > {
  open: boolean
  /** The id of the body this head controls (`useAnchoredDisclosure().bodyId`). */
  bodyId: string
  onToggle: () => void
  /**
   * The value of `data-block-head`. The sticky-header manager and the collapse
   * anchor find heads by this attribute and read the head's own classes
   * (`task-head`, `task-toggle`, `handback-head`) to pick a layer, so a head
   * keeps the class it has today. Omit it for a head that is not a sticky block
   * header; it then also drops the `block-head` base class.
   */
  blockHead?: string
  /** `data-sticky-open`: a head that reads open or closed apart from its block. */
  stickyOpen?: boolean
  /** Chevron look; `false` for a head that draws its own. Default `block`. */
  chevron?: ChevronVariant | false
  /** Where the chevron sits. Default `end`. */
  chevronAt?: 'start' | 'end'
  children?: ReactNode
}

/**
 * The head button of a collapsible block: `aria-expanded`, `aria-controls`,
 * `data-block-head` and the chevron, wired to `useAnchoredDisclosure`.
 *
 * The head must be a direct child of the element that carries `data-block`;
 * both the sticky stack and the collapse anchor walk the block's direct
 * children. The ref goes to the button.
 */
export const DisclosureHead = forwardRef<HTMLButtonElement, DisclosureHeadProps>(
  function DisclosureHead(
    {
      open,
      bodyId,
      onToggle,
      blockHead,
      stickyOpen,
      chevron = 'block',
      chevronAt = 'end',
      className,
      children,
      ...rest
    },
    ref,
  ) {
    const mark = chevron ? <Chevron variant={chevron} open={open} /> : null
    const classes = [blockHead !== undefined ? 'block-head' : '', className ?? '']
      .filter(Boolean)
      .join(' ')
    return (
      <button
        {...rest}
        ref={ref}
        type="button"
        className={classes || undefined}
        data-block-head={blockHead}
        data-sticky-open={
          stickyOpen === undefined ? undefined : stickyOpen ? 'true' : 'false'
        }
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={bodyId}
      >
        {chevronAt === 'start' ? mark : null}
        {children}
        {chevronAt === 'end' ? mark : null}
      </button>
    )
  },
)
