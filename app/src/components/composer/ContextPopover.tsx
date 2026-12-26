import type { HTMLAttributes, RefAttributes } from 'react'
import type { SessionWord } from '../../status'
import { Tooltip } from '../Tooltip'
import { StatusDot } from '../ui/StatusDot'
import type { ContextUsage } from './context-usage'

interface ContextPopoverProps {
  /** Position, hover and focus handling from the popover hooks. */
  panelProps: HTMLAttributes<HTMLDivElement> & RefAttributes<HTMLDivElement>
  usage: ContextUsage
  word: SessionWord
  title: string
  model: string
  effort: string
  /** Whether compact runs at once or only writes the command into the prompt. */
  compactRuns: boolean
  onCompact: () => void
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="context-pop-row">
      <span>{label}</span>
      <Tooltip content={value}>
        <b>{value}</b>
      </Tooltip>
    </div>
  )
}

/** What the context ring shows on hover, focus or click. */
export function ContextPopover({
  panelProps,
  usage,
  word,
  title,
  model,
  effort,
  compactRuns,
  onCompact,
}: ContextPopoverProps) {
  const known = usage.percentText !== null
  const compactAction = compactRuns
    ? 'Run /compact'
    : 'Put /compact in the composer'
  return (
    <div
      {...panelProps}
      className="context-pop"
      role="dialog"
      aria-label="Session context"
    >
      <div className="context-pop-head">
        <span>session context</span>
        <span>local</span>
      </div>

      <div className="context-pop-status">
        <StatusDot word={word} size="small" />
        <b>{word}</b>
        <span>session status</span>
      </div>

      <div className="context-pop-value">
        <b>{usage.used}</b> / {usage.window}
        {known ? <span>{usage.percentText}</span> : null}
      </div>
      <div className="context-pop-sub">
        {known
          ? 'used / window · as of the last request'
          : 'context unknown · the next result fills this in'}
      </div>

      <div className="context-pop-details">
        <Detail label="session" value={title} />
        <Detail label="model" value={model} />
        <Detail label="effort" value={effort} />
      </div>

      <div className="context-pop-foot">
        <Tooltip content={`${compactAction} · summarise older context`}>
          <button
            type="button"
            className="context-pop-compact"
            aria-label={`${compactAction} to compact the session`}
            onClick={onCompact}
          >
            <span className="context-pop-glyph" aria-hidden="true">
              ⇣
            </span>
            <span>compact</span>
          </button>
        </Tooltip>
        <Tooltip content={title}>
          <span className="context-pop-hint">{title}</span>
        </Tooltip>
      </div>
    </div>
  )
}
