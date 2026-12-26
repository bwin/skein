import type { ReactNode } from 'react'
import { useAnchoredDisclosure } from '../../ui/useAnchoredDisclosure'
import { DisclosureHead } from '../ui/DisclosureHead'
import { BlockChevron } from './BlockChevron'

/**
 * One assistant half-turn: a real ASSISTANT header button and the single body
 * that owns every assistant artifact until the next user prompt.
 *
 * The header is the whole row, so clicking anywhere on it toggles the turn.
 * The body is hidden, never unmounted: text clamp state, tool group state and
 * expanded tool results survive collapse and re-expand. The header keeps the
 * turn stamp and the minimap role so the half-turn still opens a block while
 * collapsed and the footer reveal still resolves through it.
 */
export function AssistantHalfTurn({
  turn,
  children,
}: {
  turn?: number
  children: ReactNode
}) {
  const { open, toggle, anchorRef, bodyId, bodyProps } =
    useAnchoredDisclosure<HTMLButtonElement>({ defaultOpen: true })

  return (
    <>
      <DisclosureHead
        ref={anchorRef}
        open={open}
        bodyId={bodyId}
        onToggle={toggle}
        chevron={false}
        className="text-role-line is-standalone assistant-turn-head"
        data-turn={turn}
        data-mm-role="assistant"
        data-mm-kind="turn-head"
        aria-label={`${open ? 'Collapse' : 'Expand'} assistant turn`}
      >
        <span className="text-role">assistant</span>
        <span className="text-rule" aria-hidden="true" />
        <BlockChevron open={open} />
      </DisclosureHead>
      <div className="assistant-turn-body" data-mm-part="turn-body" {...bodyProps}>
        {children}
      </div>
    </>
  )
}
