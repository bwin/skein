import { useEffect, useRef, useState } from 'react'
import { MOCK_SCENARIOS } from '../fixture-kit/scenarios'
import type { MockScenario } from '../fixture-kit/scenarios/types'
import { Tooltip } from '../components/Tooltip'
import { MockAttachmentPlayground, MockQueuePlayground } from './MockComposerPlaygrounds'
import { MockCrewTwo } from './MockCrewTwo'
import { MockReplay } from './replay/MockReplay'
import { MockInertComposer } from './MockInert'
import { MockAppFrame, MockShellPane } from './MockShell'
import { MockThinkingPlayground } from './MockThinking'
import { MockTooltipPlayground } from './MockTooltip'
import { MockHead } from './MockHead'
import { MockRail, filterScenarios } from './MockRail'
import { useOpenOnEntry } from './open-on-entry'
import { useShowLastOnEntry } from './show-last-on-entry'
import { useMockRun, type MockRun } from './useMockRun'

function classes(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}

/** Kinds that mount the app's own session pane over the seeded stores. */
const SHELL_KINDS: MockScenario['kind'][] = ['session', 'draft', 'first-turn', 'compaction']

function bodyClass(kind: MockScenario['kind']): string {
  if (SHELL_KINDS.includes(kind) || kind === 'crew-two' || kind === 'replay') return 'is-session'
  return kind === 'states' ? 'is-fill' : 'is-scroll'
}

interface StageProps {
  run: MockRun
  railOpen: boolean
  onToggleRail: () => void
  onNotice: (notice: string) => void
}

/** The scenario's canvas: real components, mounted once the stores are seeded. */
function MockStage({ run, railOpen, onToggleRail, onNotice }: StageProps) {
  const { scenario } = run
  const view = scenario.views[run.viewIndex]
  if (SHELL_KINDS.includes(scenario.kind)) {
    return (
      <MockInertComposer onBlocked={onNotice}>
        <div className="shell-body is-rail-closed">
          <MockShellPane railVisible={railOpen} onToggleRail={onToggleRail} />
        </div>
      </MockInertComposer>
    )
  }
  switch (scenario.kind) {
    case 'states':
      return (
        <MockInertComposer onBlocked={onNotice}>
          <MockAppFrame />
        </MockInertComposer>
      )
    case 'queue-playground':
      return <MockQueuePlayground />
    case 'attachment-playground':
      return <MockAttachmentPlayground />
    case 'thinking-playground':
      return <MockThinkingPlayground variant={view.id} />
    case 'tooltip-playground':
      return <MockTooltipPlayground />
    case 'crew-two':
      return <MockCrewTwo />
    case 'replay':
      return <MockReplay />
    default:
      return null
  }
}

export function MockGallery() {
  const run = useMockRun()
  const { scenario } = run
  // The session header's left toggle owns the gallery scenario rail, matching
  // the app shell's rail affordance. Kept here so the rail can hide without
  // unmounting the scenario.
  const [railOpen, setRailOpen] = useState(true)
  // Local-only scenario filter. It never changes the selected scenario, so a
  // query that hides the active card leaves the canvas on that scenario.
  const [scenarioFilter, setScenarioFilter] = useState('')
  const [notice, setNotice] = useState('')
  const panelRef = useRef<HTMLDivElement | null>(null)

  useOpenOnEntry(panelRef, scenario, run.mountKey)
  const stageEndsInTranscript = bodyClass(scenario.kind) === 'is-session' && scenario.kind !== 'crew-two'
  useShowLastOnEntry(panelRef, stageEndsInTranscript, run.mountKey)

  useEffect(() => {
    setNotice('')
  }, [run.mountKey])
  useEffect(() => {
    const previous = document.title
    document.title = 'Skein · mock gallery'
    return () => {
      document.title = previous
    }
  }, [])

  const total = filterScenarios(scenarioFilter).length

  return (
    <div className="app mock-gallery" data-scenario={scenario.id}>
      <header className="topbar app-topbar mock-topbar">
        <div className="brand">
          skein<span className="brand-slash">/</span>mock
        </div>
        <span className="mock-topbar-tag">design gallery</span>
        <span className="topbar-spacer" />
        <span className="topbar-count">
          {scenarioFilter.trim()
            ? `${total} of ${MOCK_SCENARIOS.length} scenarios`
            : `${MOCK_SCENARIOS.length} scenarios`}{' '}
          · typed fixtures
        </span>
        <Tooltip content="Return to the live session shell">
          <a className="mock-topbar-link" href="?">
            session shell →
          </a>
        </Tooltip>
      </header>

      <div className={classes('mock-body', !railOpen && 'is-rail-closed')}>
        {railOpen ? (
          <MockRail run={run} filter={scenarioFilter} onFilter={setScenarioFilter} />
        ) : null}

        <main className="mock-canvas" aria-label="Scenario canvas">
          <MockHead run={run} panelRef={panelRef} notice={notice} />

          <div
            id="mock-view-panel"
            ref={panelRef}
            className={classes('mock-canvas-body', bodyClass(scenario.kind))}
            role={scenario.views.length > 1 ? 'tabpanel' : undefined}
            aria-labelledby={
              scenario.views.length > 1
                ? `mock-tab-${scenario.id}-${scenario.views[run.viewIndex].id}`
                : undefined
            }
          >
            {run.ready ? (
              <MockStage
                key={run.mountKey}
                run={run}
                railOpen={railOpen}
                onToggleRail={() => setRailOpen((value) => !value)}
                onNotice={setNotice}
              />
            ) : null}
          </div>
        </main>
      </div>
    </div>
  )
}
