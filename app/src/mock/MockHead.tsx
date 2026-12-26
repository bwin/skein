import type { KeyboardEvent, RefObject } from 'react'
import { Tooltip } from '../components/Tooltip'
import {
  CompactionControls,
  FirstTurnControls,
  QuickFocusButton,
  TurnModeControls,
} from './MockControls'
import type { MockRun } from './useMockRun'

function SceneControls({ run, panelRef }: { run: MockRun; panelRef: RefObject<HTMLElement> }) {
  const { scenario, viewIndex } = run
  const canAdvance = viewIndex < scenario.views.length - 1
  return (
    <>
      {scenario.turnModeSwitch ? <TurnModeControls /> : null}
      {scenario.kind === 'compaction' ? <CompactionControls run={run} /> : null}
      {scenario.kind === 'first-turn' ? <FirstTurnControls run={run} /> : null}
      {viewIndex > 0 ? (
        <button type="button" className="btn" data-action="reset" onClick={run.reset}>
          reset
        </button>
      ) : null}
      {scenario.advanceLabel && canAdvance ? (
        <button
          type="button"
          className="btn btn-primary"
          data-action="advance"
          onClick={() => run.goToView(viewIndex + 1)}
        >
          {scenario.advanceLabel} →
        </button>
      ) : null}
      <QuickFocusButton scenario={scenario} panelRef={panelRef} />
    </>
  )
}

function ViewTabs({ run }: { run: MockRun }) {
  const { scenario, viewIndex } = run
  const current = scenario.views[viewIndex] ?? scenario.views[0]

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = scenario.views.length - 1
    let next = index
    if (event.key === 'ArrowRight') next = index === last ? 0 : index + 1
    else if (event.key === 'ArrowLeft') next = index === 0 ? last : index - 1
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = last
    else return

    event.preventDefault()
    run.goToView(next)
    const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
      '[role="tab"]',
    )
    tabs?.[next]?.focus()
  }

  return (
    <div className="mock-tabs" role="tablist" aria-label="Scenario views">
      {scenario.views.map((item, index) => (
        <Tooltip key={item.id} content={item.hint}>
          <button
            id={`mock-tab-${scenario.id}-${item.id}`}
            type="button"
            role="tab"
            aria-selected={item.id === current.id}
            aria-controls="mock-view-panel"
            tabIndex={item.id === current.id ? 0 : -1}
            className={`mock-tab${item.id === current.id ? ' is-active' : ''}`}
            data-view={item.id}
            onClick={() => run.goToView(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {item.label}
          </button>
        </Tooltip>
      ))}
    </div>
  )
}

interface HeadProps {
  run: MockRun
  panelRef: RefObject<HTMLElement>
  notice: string
}

/** The scenario's title, blurb, notes, view tabs and its own buttons. */
export function MockHead({ run, panelRef, notice }: HeadProps) {
  const { scenario, viewIndex } = run
  const view = scenario.views[viewIndex] ?? scenario.views[0]
  return (
    <header className="mock-head">
      <div className="mock-head-copy">
        <div className="mock-kicker">
          {scenario.group} / {scenario.kind}
        </div>
        <h1 className="mock-title">{scenario.title}</h1>
        <p className="mock-blurb">{scenario.blurb}</p>
        {scenario.notes?.length ? (
          <div className="mock-notes">
            {scenario.notes.map((note) => (
              <span key={note}>{note}</span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="mock-head-actions">
        {scenario.views.length > 1 ? <ViewTabs run={run} /> : null}
        <div className="mock-head-buttons">
          {run.ready ? <SceneControls run={run} panelRef={panelRef} /> : null}
        </div>
        <div className="mock-view-hint">{view.hint}</div>
        {notice ? (
          <div className="mock-notice" role="status">
            {notice}
          </div>
        ) : null}
      </div>
    </header>
  )
}
