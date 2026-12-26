import { useEffect } from 'react'
import type { KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { ContextMeter } from '../model'
import type { SessionStatus } from '../sessions'
import { sessionWord } from '../status'
import type { SessionWord } from '../status'
import { usePopover } from '../ui/usePopover'
import { usePopoverHover } from '../ui/usePopoverHover'
import { ContextPopover } from './composer/ContextPopover'
import { contextUsage } from './composer/context-usage'
import type { ContextUsage } from './composer/context-usage'
import { StatusDot } from './ui/StatusDot'

const RADIUS = 7
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const OPEN_KEYS = ['Enter', ' ', 'ArrowDown', 'ArrowUp']

export interface ContextStatusProps {
  context: ContextMeter
  status: SessionStatus
  stopping: boolean
  requesting: boolean
  /** The word to show when the status alone does not tell, e.g. before a start. */
  statusWord?: SessionWord
  sessionTitle?: string
  /** What the process applied; null shows a dash. */
  appliedModel?: string | null
  /** `''` is the CLI default; null shows a dash. */
  appliedEffort?: string | null
  /** Called by the popover's compact action. */
  onCompact?: () => void
  /** False when `onCompact` only writes the command into the prompt. */
  compactRuns?: boolean
  /** True while the ring travels; an open popover goes along. */
  moving?: boolean
}

function UsageArc({ percent, tone }: Pick<ContextUsage, 'percent' | 'tone'>) {
  const circle = { cx: 9, cy: 9, r: RADIUS, fill: 'none', strokeWidth: 1.4 }
  const filled = percent === null ? 0 : Math.min(100, Math.max(0, percent)) / 100
  return (
    <svg
      className="context-status-ring"
      viewBox="0 0 18 18"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
    >
      <circle className="context-status-track" {...circle} />
      {percent === null ? null : (
        <circle
          className={`context-status-progress ${tone}`}
          {...circle}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - filled)}
          transform="rotate(-90 9 9)"
        />
      )}
    </svg>
  )
}

/**
 * Context usage ring around the composer status dot. The dot keeps the session
 * state; the arc only reports prompt tokens from the last request. Hover or
 * focus shows the popover, a click or Enter pins it and moves focus into it.
 */
export function ContextStatus({
  context,
  status,
  stopping,
  requesting,
  statusWord,
  sessionTitle,
  appliedModel,
  appliedEffort,
  onCompact,
  compactRuns = true,
  moving = false,
}: ContextStatusProps) {
  const popover = usePopover({ side: 'above', align: 'center', gap: 8 })
  const hover = usePopoverHover(popover)
  const word = statusWord ?? sessionWord(status, { stopping, requesting })
  const usage = contextUsage(context)
  const amount =
    usage.percentText === null
      ? 'Context usage unknown.'
      : `Context: ${usage.used} of ${usage.window} tokens used, ${usage.percentText}.`

  const { open, update } = popover
  useEffect(() => {
    if (!open || !moving) return
    let frame = 0
    const follow = () => {
      update()
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => {
      cancelAnimationFrame(frame)
      update()
    }
  }, [open, moving, update])

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!OPEN_KEYS.includes(event.key)) return
    event.preventDefault()
    popover.openPopover('key')
  }

  const compact = () => {
    popover.close('select')
    onCompact?.()
  }

  return (
    <>
      <button
        {...popover.triggerProps}
        {...hover.triggerHoverProps}
        type="button"
        className={`context-status ${usage.tone}`}
        aria-haspopup="dialog"
        aria-label={`${amount} Session status ${word}. Open context details.`}
        onClick={() => popover.openPopover('press')}
        onKeyDown={onKeyDown}
      >
        <UsageArc percent={usage.percent} tone={usage.tone} />
        <span className="context-status-dot">
          <StatusDot word={word} size="small" />
        </span>
      </button>

      {popover.open
        ? createPortal(
            <ContextPopover
              panelProps={{ ...popover.popoverProps, ...hover.panelHoverProps }}
              usage={usage}
              word={word}
              title={sessionTitle?.trim() || 'untitled session'}
              model={appliedModel || '—'}
              effort={appliedEffort === '' ? 'CLI default' : appliedEffort || '—'}
              compactRuns={compactRuns}
              onCompact={compact}
            />,
            document.body,
          )
        : null}
    </>
  )
}
