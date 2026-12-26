import { memo } from 'react'
import type { ThinkingEntry } from '../model'
import { useAnchoredDisclosure } from '../ui/useAnchoredDisclosure'
import { sameData } from './transcript/same-data'
import { DisclosureHead } from './ui/DisclosureHead'

interface ThinkingBlockProps {
  /** `buildModel` keeps only thoughts with text, so there is always a body. */
  entry: ThinkingEntry
  turn?: number
  /** The reader opened or closed the thought. Keep it stable: the block is memoised. */
  onOpenChange?: (entryKey: string, open: boolean) => void
}

/**
 * One assistant thought. The header is a real disclosure and an ordinary
 * sticky block header (`data-block-head="thinking"`), so it stacks below the
 * tool-group head when this row is inside a bulk tool group. The expanded body
 * grows to its full content height; the transcript scrolls, not the block.
 */
export const ThinkingBlock = memo(function ThinkingBlock({
  entry,
  turn,
  onOpenChange,
}: ThinkingBlockProps) {
  const { open, mounted, toggle, anchorRef, bodyId, bodyProps } =
    useAnchoredDisclosure<HTMLElement>({
      onOpenChange: (next) => onOpenChange?.(entry.key, next),
    })

  return (
    <section
      className="thinking-block"
      data-mm-kind="thinking"
      data-block="thinking"
      data-block-open={open ? 'true' : 'false'}
      data-turn={turn}
      ref={anchorRef}
    >
      <DisclosureHead
        open={open}
        bodyId={bodyId}
        onToggle={toggle}
        blockHead="thinking"
        chevron="thinking"
        chevronAt="start"
        className="thinking-head"
      >
        <span className="thinking-label">thinking</span>
      </DisclosureHead>
      {mounted ? (
        <div
          className="thinking-body"
          role="group"
          aria-label="Assistant thinking"
          {...bodyProps}
        >
          {entry.text}
        </div>
      ) : null}
    </section>
  )
}, sameData)
