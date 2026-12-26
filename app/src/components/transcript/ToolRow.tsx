import { memo } from 'react'
import type { ReplayModel, ToolEntry } from '../../model'
import { formatToolInput } from '../../format'
import { useAnchoredDisclosure } from '../../ui/useAnchoredDisclosure'
import { Tooltip } from '../Tooltip'
import { DisclosureHead } from '../ui/DisclosureHead'
import { BlockChevron } from './BlockChevron'
import { sameToolRow } from './same-data'
import { ToolCommand, ToolResult } from './ToolResult'
import { commandText, toolStatus } from './tool-summary'
import { useTextOverflow } from './useTextOverflow'

/** The shared tool summary caps at 150 compact characters. */
const TOOL_SUMMARY_MAX = 150

function ToolOutcome({ entry }: { entry: ToolEntry }) {
  if (entry.result) {
    const { isError } = entry.result
    return (
      <span className={isError ? 'result-state is-error' : 'result-state'}>
        {isError ? 'error' : 'ok'}
      </span>
    )
  }
  return (
    <Tooltip content="running" attachTo="focusable-parent">
      <span className="tool-running" role="img" aria-label="running">
        <span className="tool-running-spinner" aria-hidden="true" />
      </span>
    </Tooltip>
  )
}

export const ToolRow = memo(function ToolRow({
  entry,
  model,
  turn,
  pinned = false,
  onOpenChange,
}: {
  entry: ToolEntry
  model: ReplayModel
  turn?: number
  /** This call is a failed/denied pinned row in a collapsed tool group. */
  pinned?: boolean
  /** The reader opened or closed the row. Keep it stable: the row is memoised. */
  onOpenChange?: (entryKey: string, open: boolean) => void
}) {
  const { open, mounted, toggle, anchorRef, bodyId, bodyProps } =
    useAnchoredDisclosure<HTMLDivElement>({
      onOpenChange: (next) => onOpenChange?.(entry.key, next),
    })
  const result = entry.result
  const summary = formatToolInput(entry.name, entry.input)
  const [summaryRef, summaryOverflow] = useTextOverflow<HTMLSpanElement>(summary)
  const command = commandText(entry)
  // The head summary may be cut by the formatter or by the flex row. Both are
  // truncation; the open body then shows the whole command.
  const commandTruncated =
    command !== '' &&
    (command.replace(/\s+/g, ' ').trim().length > TOOL_SUMMARY_MAX ||
      summaryOverflow)
  const denial = model.denials[entry.toolUseId]

  return (
    <div
      className={`tool-row${result?.isError ? ' has-error' : ''}`}
      data-mm-kind="tool"
      data-mm-tool={entry.name}
      data-mm-status={toolStatus(entry)}
      data-pinned={pinned ? 'true' : undefined}
      data-block="tool"
      data-block-open={open ? 'true' : 'false'}
      data-turn={turn}
      ref={anchorRef}
      aria-busy={!result}
    >
      <DisclosureHead
        open={open}
        bodyId={bodyId}
        onToggle={toggle}
        blockHead="tool"
        chevron={false}
        className="tool-head"
        aria-busy={!result}
      >
        <span className="tool-kind">tool</span>
        <span className="tool-name">{entry.name}</span>
        <Tooltip content={summary || entry.name} attachTo="focusable-parent">
          <span className="tool-summary" ref={summaryRef}>
            {summary || '—'}
          </span>
        </Tooltip>
        {denial ? (
          <Tooltip content={denial.message} attachTo="focusable-parent">
            <span className="deny-badge">denied</span>
          </Tooltip>
        ) : null}
        <ToolOutcome entry={entry} />
        <BlockChevron
          open={open}
          hint={open ? 'Collapse result' : 'Expand result'}
        />
      </DisclosureHead>

      {mounted ? (
        <div className="tool-expanded" {...bodyProps}>
          {commandTruncated ? <ToolCommand command={command} /> : null}
          <ToolResult entry={entry} />
        </div>
      ) : null}
    </div>
  )
}, sameToolRow)
