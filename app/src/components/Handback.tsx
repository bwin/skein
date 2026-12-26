import { countLines, summaryPreview } from '../format'
import { useAnchoredDisclosure } from '../ui/useAnchoredDisclosure'
import { Markdown } from './Markdown'
import { Tooltip } from './Tooltip'
import { BlockChevron } from './transcript/BlockChevron'
import { countOf } from './transcript/count-of'
import { DisclosureHead } from './ui/DisclosureHead'

/** How much of the report the minimap's hover card can show. */
const EXCERPT_MAX = 240

interface HandbackProps {
  text: string
  /** `hand-back`, or `background report` for an agent that ran in the background. */
  label?: string
}

/**
 * The report a subagent hands back. The header is the whole button, and an open
 * body grows to its full height. The transcript owns the scroll; there is no
 * inner report scroller.
 */
export function Handback({ text, label = 'hand-back' }: HandbackProps) {
  const { open, mounted, toggle, anchorRef, bodyId, bodyProps } =
    useAnchoredDisclosure<HTMLDivElement>()
  const lines = countLines(text)

  return (
    <div
      className="handback"
      data-mm-kind="handback"
      data-block="handback"
      data-block-open={open ? 'true' : 'false'}
      data-mm-label={label}
      data-mm-lines={lines}
      data-mm-excerpt={summaryPreview(text.slice(0, EXCERPT_MAX * 8), EXCERPT_MAX)}
      ref={anchorRef}
    >
      <Tooltip content={`${open ? 'Collapse' : 'Expand'} ${label}`}>
        <DisclosureHead
          open={open}
          bodyId={bodyId}
          onToggle={toggle}
          blockHead="handback"
          chevron={false}
          className="handback-head"
        >
          <span className="handback-label">{label}</span>
          <span className="block-head-spacer" />
          <span className="handback-count">{countOf(lines, 'line')}</span>
          <BlockChevron open={open} />
        </DisclosureHead>
      </Tooltip>
      {mounted ? (
        <div className="handback-body" {...bodyProps}>
          <Markdown text={text} className="handback-text" />
        </div>
      ) : null}
    </div>
  )
}
