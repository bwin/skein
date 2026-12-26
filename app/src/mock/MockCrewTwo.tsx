import { Fragment, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { buildModel } from '../model'
import type { TaskStatus } from '../model'
import { formatCost } from '../format'
import { useSessionsStore } from '../sessions'
import { Transcript } from '../components/Transcript'
import { SessionMinimap } from '../components/SessionMinimap'
import { Composer } from '../components/Composer'
import { Tooltip } from '../components/Tooltip'
import { MockInertComposer } from './MockInert'
import echoLoader from '../assets/loader-echo.svg'
import {
  CREW_TWO_DOCS_EVENTS,
  CREW_TWO_IDS,
  CREW_TWO_PARENT_EVENTS,
  CREW_TWO_RELEASE_EVENTS,
} from '../fixture-kit/scenarios/crew-two'
import { PROJECT, REPO } from '../fixture-kit/workspace'
import './mock-crew.css'
import './mock-crew-dots.css'

const CREW_WIDTHS = [420, 460, 520] as const

type PaneId = 'docs' | 'release'

interface PaneSpec {
  id: PaneId
  name: string
  type: string
  modelName: string
  status: Extract<TaskStatus, 'completed' | 'running'>
  costUsd: number
  events: typeof CREW_TWO_DOCS_EVENTS
}

const PANES: PaneSpec[] = [
  {
    id: 'docs',
    name: 'Docs build sweep',
    type: 'general-purpose',
    modelName: 'opus-4-6',
    status: 'completed',
    costUsd: 0.187,
    events: CREW_TWO_DOCS_EVENTS,
  },
  {
    id: 'release',
    name: 'Release trace',
    type: 'Explore',
    modelName: 'opus-4-6',
    status: 'running',
    costUsd: 0.121,
    events: CREW_TWO_RELEASE_EVENTS,
  },
]

const SESSIONS = [
  {
    title: 'Docs build + release script',
    status: 'working',
    time: 'now',
    cost: '$0.69',
    selected: true,
  },
  {
    title: 'Audit exporter dead branches',
    status: 'active',
    time: '2m',
    cost: '$0.41',
    selected: false,
  },
  {
    title: 'Sweep exporter and report back',
    status: 'idle',
    time: '12m',
    cost: '$0.15',
    selected: false,
  },
  {
    title: 'Depth two branch sweep',
    status: 'working',
    time: '21m',
    cost: '$0.33',
    selected: false,
  },
]

function classes(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}

interface CrewPaneProps {
  pane: PaneSpec
  active: boolean
  wide: boolean
  onActivate: (id: PaneId) => void
}

function CrewPane({ pane, active, wide, onActivate }: CrewPaneProps) {
  const model = useMemo(() => buildModel(pane.events), [pane.events])
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const tools = useMemo(
    () => model.entries.filter((entry) => entry.kind === 'tool').length,
    [model],
  )
  const running = pane.status === 'running'

  return (
    <section
      className={classes('crew-demo-pane', active && 'is-active', running && 'is-running')}
      aria-label={`${pane.name} subagent, ${pane.status}`}
      data-crew-pane={pane.id}
      data-active={active}
      onClick={() => onActivate(pane.id)}
    >
      <header className="crew-demo-pane-head">
        <div className="crew-demo-pane-line">
          <span
            className={classes(
              'crew-demo-dot',
              running ? 'is-running' : 'is-done',
            )}
            aria-hidden="true"
          />
          <Tooltip content={pane.name}>
            <span className="crew-demo-pane-name">{pane.name}</span>
          </Tooltip>
          <span
            className={classes(
              'crew-demo-pill',
              running ? 'is-running' : 'is-done',
            )}
          >
            {pane.status}
          </span>
          <span className="crew-demo-spacer" />
          <button
            type="button"
            className={classes('crew-demo-focus', active && 'is-active')}
            aria-pressed={active}
            data-crew-focus={pane.id}
            onClick={(event) => {
              event.stopPropagation()
              onActivate(pane.id)
            }}
          >
            {active ? 'focused' : 'focus'}
          </button>
        </div>
        <div className="crew-demo-pane-meta">
          <span>{pane.type}</span>
          <span aria-hidden="true">·</span>
          <span>depth 1</span>
          <span aria-hidden="true">·</span>
          <span>{pane.modelName}</span>
        </div>
      </header>

      <div className="session-transcript-pane crew-demo-pane-body">
        <div
          className="transcript-scroll crew-demo-pane-scroll"
          data-crew-scroll={pane.id}
          ref={scrollRef}
          tabIndex={0}
          aria-label={`${pane.name} transcript`}
        >
          <Transcript
            model={model}
            onFocus={() => onActivate(pane.id)}
            emptyTitle="No subagent transcript yet."
            emptyNote="The fork has not produced a block."
          />
        </div>
        <SessionMinimap scrollerRef={scrollRef} wide={wide} />
      </div>

      <footer className="crew-demo-pane-foot">
        <span className="crew-demo-cost">{formatCost(pane.costUsd)}</span>
        <span className="crew-demo-sep" aria-hidden="true">·</span>
        <span>{model.eventCount} events</span>
        <span className="crew-demo-sep" aria-hidden="true">·</span>
        <span>{tools} tools</span>
        <span className="crew-demo-sep" aria-hidden="true">·</span>
        <span className={running ? 'crew-demo-status is-running' : 'crew-demo-status is-done'}>
          {running ? 'running' : 'done'}
        </span>
        {running ? (
          <img
            className="crew-demo-loader"
            src={echoLoader}
            width={13}
            height={13}
            alt=""
          />
        ) : null}
      </footer>
    </section>
  )
}

/**
 * Mock-only three-column session slice: compact session list, the parent
 * session with its real inert Composer, and a wide crew column holding two
 * independently scrolling subagent transcripts. The parent keeps the main
 * composer; subagent panes are header + transcript + minimap + footer only.
 * No model calls, no server: typing is local and send/stop/attach never leave
 * the page. Only the app settings store is read, for the wide minimap.
 */
export function MockCrewTwo() {
  const [activePane, setActivePane] = useState<PaneId>('release')
  const [width, setWidth] = useState<number>(460)
  const wideMinimap = useSessionsStore((store) => store.settings.wideMinimap)
  const parentModel = useMemo(() => buildModel(CREW_TWO_PARENT_EVENTS), [])
  const parentScrollRef = useRef<HTMLDivElement | null>(null)

  const focusParentTask = (taskId: string) => {
    const task = parentModel.tasks[taskId]
    if (!task) return
    if (task.toolUseId === CREW_TWO_IDS.docsTool) setActivePane('docs')
    else if (task.toolUseId === CREW_TWO_IDS.releaseTool) setActivePane('release')
  }

  return (
    <div
      className="crew-demo"
      data-crew-demo=""
      data-crew-width={width}
      style={{ '--crew-demo-w': `${width}px` } as CSSProperties}
    >
      <aside className="crew-demo-list" aria-label="Compact session list">
        <div className="crew-demo-list-head">
          <span className="crew-demo-list-title">sessions</span>
          <span className="crew-demo-list-count">4</span>
        </div>
        <div className="crew-demo-filter" aria-hidden="true">
          filter title, project, cwd…
        </div>
        <div className="crew-demo-session-list">
          {SESSIONS.map((session) => (
            <div
              key={session.title}
              className={classes('session-row', session.selected && 'is-selected')}
              aria-current={session.selected ? 'page' : undefined}
            >
              <div className="session-row-top">
                <span className={classes('session-dot', `is-${session.status}`)} aria-hidden="true" />
                <span className="session-row-title">{session.title}</span>
                <span className="session-row-time">{session.time}</span>
              </div>
              <div className="session-row-project">
                <span className="session-project-name">{PROJECT}</span>
              </div>
              <div className="session-row-meta">
                <span className="session-status-word">{session.status}</span>
                <span>{session.cost}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="crew-demo-list-foot">
          <span className="crew-demo-foot-dot" />
          1 active · 4 sessions
        </div>
      </aside>

      <section className="crew-demo-parent" aria-label="Parent session">
        <header className="session-head crew-demo-parent-head">
          <div className="session-head-main">
            <h1 className="session-title">
              <Tooltip content={`Docs build + release script · working · provider claude · 7b8d3a10 · ${REPO} · ${PROJECT} · opus-4-6`}>
                <span className="session-title-text" tabIndex={0}>
                  Docs build + release script
                </span>
              </Tooltip>
            </h1>
          </div>
          <div className="crew-demo-parent-stats">
            <div className="session-stat">
              <span className="session-stat-label">cost</span>
              <span className="session-stat-value">{formatCost(0.688)}</span>
            </div>
            <div className="session-stat">
              <span className="session-stat-label">agents</span>
              <span className="session-stat-value">2</span>
            </div>
          </div>
        </header>

        <div className="session-transcript-pane crew-demo-parent-pane">
          <div
            className="transcript-scroll crew-demo-parent-scroll"
            ref={parentScrollRef}
            aria-label="Parent transcript"
          >
            <Transcript
              model={parentModel}
              onFocus={focusParentTask}
              emptyTitle="No parent transcript."
              emptyNote="The parent prompt is missing from this fixture."
            />
          </div>
          <SessionMinimap scrollerRef={parentScrollRef} wide={wideMinimap} />
        </div>

        <div className="crew-demo-composer">
          <MockInertComposer>
            <Composer
              sessionId="mock-crew-parent"
              status="working"
              stopping={false}
              requesting
              queueCount={0}
              error={null}
              onSend={async () => false}
              onInterrupt={async () => false}
              onStopAll={async () => false}
            />
          </MockInertComposer>
        </div>

        <footer className="crew-demo-parent-foot">
          <span className="crew-demo-parent-fixture">mock-pair</span>
          <span className="crew-demo-sep" aria-hidden="true">·</span>
          <span>{parentModel.eventCount} events</span>
          <span className="crew-demo-sep" aria-hidden="true">·</span>
          <span>2 agents</span>
          <span className="crew-demo-sep" aria-hidden="true">·</span>
          <span>turn in flight</span>
          <span className="crew-demo-spacer" />
          <img
            className="crew-demo-loader"
            src={echoLoader}
            width={13}
            height={13}
            alt=""
          />
          <span className="crew-demo-status is-working">working</span>
        </footer>
      </section>

      <aside className="crew-demo-crew" aria-label="Crew column">
        <header className="crew-demo-crew-head">
          <div className="crew-demo-crew-copy">
            <div className="crew-demo-crew-line">
              <span className="crew-demo-crew-title">crew</span>
              <span className="crew-demo-crew-count">2 subagent sessions</span>
              <span className="crew-demo-crew-measure">{width}px</span>
            </div>
            <div className="crew-demo-crew-note">
              Replaces the crew task list. Parent keeps its map; each pane gets its own.
            </div>
          </div>
          <div
            className="crew-demo-widths"
            role="group"
            aria-label="Crew column width"
          >
            <span className="crew-demo-width-label">width</span>
            {CREW_WIDTHS.map((value) => (
              <button
                key={value}
                type="button"
                className={classes(
                  'crew-demo-width',
                  value === width && 'is-active',
                )}
                aria-pressed={value === width}
                data-crew-width-option={value}
                onClick={() => setWidth(value)}
              >
                {value}
              </button>
            ))}
          </div>
        </header>

        <div className="crew-demo-drawer-note">
          narrow · list hidden · parent + crew split width · 3 minimaps visible
        </div>

        <div className="crew-demo-panes">
          {PANES.map((pane, index) => (
            <Fragment key={pane.id}>
              <CrewPane
                pane={pane}
                active={activePane === pane.id}
                wide={wideMinimap}
                onActivate={setActivePane}
              />
              {index === 0 ? (
                <div
                  className="crew-demo-divider"
                  role="separator"
                  aria-orientation="horizontal"
                />
              ) : null}
            </Fragment>
          ))}
        </div>
      </aside>
    </div>
  )
}
