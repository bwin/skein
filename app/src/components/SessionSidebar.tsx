import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { SessionMeta } from '../sessions'
import { instanceKey, useSessionsStore, visibleSessions } from '../sessions'
import { formatCost, formatCount, formatRelative } from '../format'
import { listedCount } from '../sessions/history'
import { PICKER_LABEL } from '../platform'
import { DRAFT_SESSION_WORD, sessionWord } from '../status'
import { SessionRow } from './SessionRow'
import { SidebarToggle } from './SidebarToggle'
import { Tooltip } from './Tooltip'
import { EmptyState } from './ui/EmptyState'
import { PickerStrip } from './ui/PickerHud'

/** Overlay state owned by App while Ctrl is held. */
export interface SessionHotkeys {
  active: boolean
  prefix: string
  /** 1-based position of the exact match in the visible list, or null. */
  exactIndex: number | null
}

interface SessionSidebarProps {
  onNavigate: () => void
  onClose?: () => void
  resizer?: ReactNode
  hotkeys: SessionHotkeys
}

type SessionsStore = ReturnType<typeof useSessionsStore.getState>
type SessionStates = SessionsStore['states']

function statusFor(session: SessionMeta, states: SessionStates) {
  return states[session.id]?.status ?? session.status ?? 'idle'
}

function wordFor(session: SessionMeta, states: SessionStates) {
  const state = states[session.id]
  return sessionWord(state?.status ?? session.status ?? 'idle', state)
}

/** Why the list has no rows. */
function emptyListTitle(store: SessionsStore): string {
  if (store.sessions.length > 0) return 'No sessions match that filter.'
  return store.connection === 'unsupported'
    ? 'The sessions cannot be read right now.'
    : 'No sessions on disk yet.'
}

/** How many sessions are listed; `—` while nothing could be read. */
function ListedCount() {
  const count = useSessionsStore(listedCount)
  return <>{count ?? formatCount(null)}</>
}

export function SessionSidebar({
  onNavigate,
  onClose,
  resizer,
  hotkeys,
}: SessionSidebarProps) {
  const sessions = useSessionsStore((state) => state.sessions)
  const states = useSessionsStore((state) => state.states)
  const selectedId = useSessionsStore((state) => state.selectedId)
  const draft = useSessionsStore((state) => state.draft)
  const selectSession = useSessionsStore((state) => state.selectSession)
  const filter = useSessionsStore((state) => state.filter)
  const setFilter = useSessionsStore((state) => state.setFilter)
  const defaultCwd = useSessionsStore((state) => state.defaultCwd)
  const openDraft = useSessionsStore((state) => state.openDraft)
  const emptyTitle = useSessionsStore(emptyListTitle)
  // The React key of every session, as a list of strings: a streamed event
  // changes `loaded` but not these, so it does not re-render the list.
  const rowKeys = useSessionsStore(
    useShallow((state) =>
      Object.fromEntries(
        state.sessions.map((session) => [session.id, instanceKey(state, session.id)]),
      ),
    ),
  )

  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const sorted = useMemo(
    () => visibleSessions(sessions, filter),
    [filter, sessions],
  )

  const activeCount = useMemo(
    () =>
      sessions.filter((session) => {
        const status = statusFor(session, states)
        return status === 'active' || status === 'working' || status === 'starting'
      }).length,
    [sessions, states],
  )

  const openSession = (id: string) => {
    void selectSession(id)
    onNavigate()
  }

  const openSessionDraft = () => {
    openDraft()
    onNavigate()
  }

  return (
    <>
      <aside
        className="session-rail is-open"
        aria-label="Sessions"
      >
        <div className="session-rail-head">
          <div>
            <div className="session-rail-title">sessions</div>
            <div className="session-rail-sub">
              all projects · <ListedCount /> on disk
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary session-new-btn"
            onClick={openSessionDraft}
          >
            + new
          </button>
          <SidebarToggle
            side="left"
            open
            label="session list"
            onToggle={onClose ?? onNavigate}
          />
        </div>

        <div className="session-filter">
          <input
            type="search"
            value={filter}
            placeholder="filter title, project, cwd…"
            spellCheck={false}
            aria-label="Filter sessions"
            onChange={(event) => setFilter(event.currentTarget.value)}
          />
          {filter ? (
            <button
              type="button"
              className="text-button"
              onClick={() => setFilter('')}
            >
              clear
            </button>
          ) : null}
        </div>

        <div className="session-list" role="list">
          {/* One list: the draft and the session it becomes are siblings in it,
              so the row keeps its element when its key moves to the session. */}
          {[
            ...(draft
              ? [
                  <SessionRow
                    key={draft.key}
                    word={DRAFT_SESSION_WORD}
                    title="New session"
                    titleTip={`New session\n${draft.cwd || 'no working directory'}\ndraft · not started`}
                    time="draft"
                    project="not started"
                    cwd={draft.cwd || 'no working directory'}
                    facts={[
                      draft.cwd.trim()
                        ? 'ready for the first prompt'
                        : 'set a working directory',
                    ]}
                    selected
                    position={null}
                    exact={false}
                    onSelect={openSessionDraft}
                  />,
                ]
              : []),
            ...sorted.map((session, index) => {
              const number = index + 1
              return (
                <SessionRow
                  key={rowKeys[session.id] ?? session.id}
                  word={wordFor(session, states)}
                  title={session.title}
                  titleTip={`${session.title}\n${session.cwd || session.slug}`}
                  time={formatRelative(session.updatedAt, now)}
                  project={session.project || 'project'}
                  cwd={session.cwd}
                  facts={[
                    formatCost(session.costUsd),
                    `${formatCount(session.agents)} agent${session.agents === 1 ? '' : 's'}`,
                  ]}
                  selected={session.id === selectedId}
                  position={hotkeys.active ? number : null}
                  exact={hotkeys.exactIndex === number}
                  onSelect={() => openSession(session.id)}
                />
              )
            }),
          ]}
          {sorted.length === 0 ? (
            <EmptyState
              density="compact"
              title={emptyTitle}
            />
          ) : null}
        </div>

        {hotkeys.active ? (
          <PickerStrip
            label={PICKER_LABEL}
            prefix={hotkeys.prefix}
            target={
              hotkeys.exactIndex !== null ? `session ${hotkeys.exactIndex}` : null
            }
          />
        ) : null}

        <div className="session-rail-foot">
          <span>{activeCount} active</span>
          <span className="session-rail-foot-spacer" />
          <Tooltip content="Open the mock UI gallery (fixtures only, no API)">
            <a className="session-rail-mock" href="?mock=1">
              mock
            </a>
          </Tooltip>
          <span className="session-rail-current">
            {defaultCwd ? defaultCwd.split(/[\\/]/).filter(Boolean).pop() : ''}
          </span>
        </div>
        {resizer}
      </aside>

      <button
        type="button"
        className="session-rail-scrim"
        aria-label="Close session list"
        onClick={onNavigate}
      />
    </>
  )
}
