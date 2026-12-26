// The gallery's own buttons for a scenario. Each one acts on the real stores
// through the run, never on a copy of a component's state.
import { useMemo, type RefObject } from 'react'
import { buildModel } from '../model'
import { MINIMAP_TURNS_OPTIONS } from '../settings'
import { useSessionsStore } from '../sessions'
import { Tooltip } from '../components/Tooltip'
import { crewOrder } from '../components/CrewRail'
import type { MockScenario } from '../fixture-kit/scenarios/types'
import type { MockRun } from './useMockRun'

const COMPACTION_QUEUES = [0, 1, 8]

export function CompactionControls({ run }: { run: MockRun }) {
  const id = run.scenario.meta?.id ?? ''
  const queued = useSessionsStore((store) => store.queues[id]?.length ?? 0)
  return (
    <>
      <span className="mock-head-label">queue</span>
      {COMPACTION_QUEUES.map((count) => (
        <button
          key={count}
          type="button"
          className="btn"
          data-compaction-queue={count}
          aria-pressed={queued === count}
          onClick={() => run.reseed({ queue: count })}
        >
          {count}
        </button>
      ))}
      <button
        type="button"
        className="btn"
        data-action="compaction-reload"
        onClick={() => run.reload({ reloaded: true, queue: queued })}
      >
        reload
      </button>
    </>
  )
}

/** Plays the draft-to-session promotion again from the held draft. */
function replay(run: MockRun) {
  run.reset()
  // The draft has to render once, or the session pane would never mount afresh.
  requestAnimationFrame(() => run.advance())
}

export function FirstTurnControls({ run }: { run: MockRun }) {
  const playing = useSessionsStore((store) => store.firstTurn !== null)
  const held = useSessionsStore((store) => store.draft !== null)
  return (
    <>
      <Tooltip content="Hold the draft sheet before the first prompt is sent.">
        <button
          type="button"
          className="btn"
          data-action="reset-first-turn"
          onClick={() => run.reset()}
        >
          reset to draft
        </button>
      </Tooltip>
      <Tooltip
        content={
          playing
            ? 'The lift is already running. Use reset or replay.'
            : 'Send the first prompt: play the 960ms 01c lift from the draft.'
        }
      >
        <button
          type="button"
          className="btn"
          data-action="trigger-first-turn"
          aria-disabled={playing || undefined}
          onClick={() => {
            if (playing) return
            if (held) run.advance()
            else replay(run)
          }}
        >
          trigger lift
        </button>
      </Tooltip>
      <Tooltip content="Back to the draft, then play the 960ms lift at once.">
        <button
          type="button"
          className="btn"
          data-action="replay-first-turn"
          onClick={() => replay(run)}
        >
          replay transition
        </button>
      </Tooltip>
    </>
  )
}

export function TurnModeControls() {
  const settings = useSessionsStore((store) => store.settings)
  const updateSettings = useSessionsStore((store) => store.updateSettings)
  const mode = settings.minimapTurns ?? 'hover'
  return (
    <>
      <span className="mock-head-label">turn numbers</span>
      {MINIMAP_TURNS_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className="btn"
          data-turn-mode={option.value}
          aria-pressed={mode === option.value}
          onClick={() => updateSettings({ ...settings, minimapTurns: option.value })}
        >
          {option.label}
        </button>
      ))}
    </>
  )
}

/**
 * Open a subagent in the real pane by pressing what a reader presses: its card
 * in the crew rail, or its entry in the header's agent menu on a narrow window.
 */
function openSubagent(panel: HTMLElement | null, index: number) {
  const card = panel?.querySelectorAll<HTMLElement>('.crew-card:not(.crew-main)')[index]
  if (card && card.offsetParent !== null) {
    card.click()
    return
  }
  panel?.querySelector<HTMLElement>('.header-agent-trigger')?.click()
  requestAnimationFrame(() => {
    const options = panel?.ownerDocument.querySelectorAll<HTMLElement>('.header-agent-option')
    options?.[index + 1]?.click()
  })
}

export function QuickFocusButton({
  scenario,
  panelRef,
}: {
  scenario: MockScenario
  panelRef: RefObject<HTMLElement>
}) {
  const quick = scenario.quickFocus
  const loaded = useSessionsStore((store) =>
    store.selectedId ? store.loaded[store.selectedId] : undefined,
  )
  const index = useMemo(() => {
    if (!quick || !loaded) return -1
    const model = buildModel(loaded.events.map((entry) => entry.event))
    return crewOrder(model).findIndex((item) => item.task.taskId === quick.taskId)
  }, [quick, loaded])
  if (!quick || index < 0) return null
  return (
    <button
      type="button"
      className="btn"
      data-action="quick-focus"
      onClick={() => openSubagent(panelRef.current, index)}
    >
      {quick.label}
    </button>
  )
}
