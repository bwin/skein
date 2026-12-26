import type { ReactNode } from 'react'
import { formatCost, formatTokens } from '../../format'
import type { HeaderStats } from '../../selectors/stats'
import type { SessionStatus } from '../../sessions'
import type { SessionStatusFlags } from '../../status'
import type { CrewItem } from '../CrewRail'
import { HeaderAgentSelect } from '../HeaderAgentSelect'
import { SidebarToggle } from '../SidebarToggle'
import { Tooltip } from '../Tooltip'

export interface PaneToggle {
  open: boolean
  /** Without a handler the toggle is visible and disabled. */
  onToggle?: () => void
}

interface SessionHeaderProps {
  title: string
  /** Everything known about the session, on the title's tooltip. */
  titleHint: string
  /** The way back to the main session; the title is its button. */
  onBack?: () => void
  stats: HeaderStats
  rail: PaneToggle
  crew: PaneToggle
  crewItems: CrewItem[]
  selectedTaskId: string | null
  sessionStatus: SessionStatus
  /** The transient flags, so the picker prints the word the header prints. */
  sessionFlags?: SessionStatusFlags
  onSelectTask: (taskId: string | null) => void
  /** What the pane itself can do, at the end of the band. */
  action?: ReactNode
  /** What the pane can do before it has anything to keep, left of the figures. */
  lead?: ReactNode
}

function TitleText({ title, hint }: { title: string; hint: string }) {
  return (
    <Tooltip content={hint}>
      <span className="session-title-text" tabIndex={0}>
        {title}
      </span>
    </Tooltip>
  )
}

function BackTitle({
  title,
  hint,
  onBack,
}: {
  title: string
  hint: string
  onBack: () => void
}) {
  const label = `Back to the main session — ${title}`
  return (
    <Tooltip content={[label, hint].filter(Boolean).join(' · ')}>
      <button
        type="button"
        className="session-back"
        aria-label={label}
        onClick={onBack}
      >
        <span className="session-back-arrow" aria-hidden="true">
          ←
        </span>
        <span className="session-back-text">{title}</span>
      </button>
    </Tooltip>
  )
}

function StatsBand({ stats }: { stats: HeaderStats }) {
  const cells: [label: string, value: ReactNode][] = [
    ['cost', formatCost(stats.cost)],
    ['tokens', formatTokens(stats.tokens)],
    ['turns', stats.turns],
    ['msgs', stats.messages],
    ['agents', stats.agents],
  ]
  return (
    <>
      {cells.map(([label, value]) => (
        <div className="session-stat" key={label}>
          <span className="session-stat-label">{label}</span>
          <span className="session-stat-value">{value}</span>
        </div>
      ))}
    </>
  )
}

/**
 * The header of every pane. There is one instance: switching between the main
 * session and a subagent changes its data, never the element.
 */
export function SessionHeader({
  title,
  titleHint,
  onBack,
  stats,
  rail,
  crew,
  crewItems,
  selectedTaskId,
  sessionStatus,
  sessionFlags,
  onSelectTask,
  action,
  lead,
}: SessionHeaderProps) {
  return (
    <header className="session-head">
      <div className="session-head-band">
        <div className="session-head-idrow">
          <SidebarToggle
            side="left"
            open={rail.open}
            onToggle={rail.onToggle}
            label="session list"
            className="session-head-toggle is-rail"
          />
          <h1 className={`session-title${onBack ? ' session-title-back' : ''}`}>
            {onBack ? (
              <BackTitle title={title} hint={titleHint} onBack={onBack} />
            ) : (
              <TitleText title={title} hint={titleHint} />
            )}
          </h1>
          <HeaderAgentSelect
            items={crewItems}
            selectedTaskId={selectedTaskId}
            sessionStatus={sessionStatus}
            sessionFlags={sessionFlags}
            sessionTitle={title}
            onSelect={onSelectTask}
          />
        </div>

        <div className="session-head-stats">
          {lead}
          <StatsBand stats={stats} />
          <SidebarToggle
            side="right"
            open={crew.open}
            onToggle={crew.onToggle}
            label="crew pane"
            className="session-head-toggle is-crew"
          />
          {action}
        </div>
      </div>
    </header>
  )
}
