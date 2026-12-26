import type { SessionWord } from '../status'
import { statusTone } from '../status'
import { Tooltip } from './Tooltip'
import { PickerBadge } from './ui/PickerHud'
import { StatusDot } from './ui/StatusDot'

export interface SessionRowProps {
  /** The status word; its dot and colour come from `status.ts`. */
  word: SessionWord
  title: string
  /** Tooltip of the title: the full title and where the session lives. */
  titleTip: string
  /** The row's age, or what stands in for it before the session exists. */
  time: string
  project: string
  cwd: string
  /** Facts printed after the status word, e.g. the cost and the agent count. */
  facts: string[]
  selected: boolean
  /** The number to type while the modifier is held; null when it is not held. */
  position: number | null
  /** The typed digits are exactly this row's number. */
  exact: boolean
  onSelect: () => void
}

/**
 * One row of the session list. A draft and the session it becomes are the same
 * row: the list gives both the same key, and only the data below changes.
 */
export function SessionRow({
  word,
  title,
  titleTip,
  time,
  project,
  cwd,
  facts,
  selected,
  position,
  exact,
  onSelect,
}: SessionRowProps) {
  const picking = position !== null
  const classes = [
    'session-row',
    word === 'not started' ? 'is-draft' : '',
    selected ? 'is-selected' : '',
    picking ? 'is-hotkey-row' : '',
    picking && exact ? 'is-hotkey-exact' : '',
  ]
  return (
    <button
      type="button"
      role="listitem"
      className={classes.filter(Boolean).join(' ')}
      aria-current={selected ? 'true' : undefined}
      onClick={onSelect}
    >
      {picking ? <PickerBadge position={position} exact={exact} /> : null}
      <div className="session-row-top">
        <Tooltip content={word} attachTo="focusable-parent">
          <span className="session-row-dot">
            <StatusDot word={word} />
          </span>
        </Tooltip>
        <Tooltip content={titleTip} attachTo="focusable-parent">
          <span className="session-row-title">{title}</span>
        </Tooltip>
        <span className="session-row-time">{time}</span>
      </div>
      <div className="session-row-project">
        <span className="session-project-name">{project}</span>
        {cwd ? <span className="session-cwd">{cwd}</span> : null}
      </div>
      <div className="session-row-meta">
        <span className="session-status-word" data-tone={statusTone(word)}>
          {word}
        </span>
        {facts.map((fact) => (
          <span key={fact}>{fact}</span>
        ))}
      </div>
    </button>
  )
}
