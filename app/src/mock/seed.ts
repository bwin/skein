// What a gallery scenario puts into the real stores. A scenario view is a full
// description of the session; this module turns the first view into a seed and
// each later view into an appended step, so a step keeps the mounted pane.
import type { Scenario, ScenarioRun, ScenarioSession, ScenarioStep, SessionChange } from '../fixture-kit/scenario'
import { seedScenario } from '../fixture-kit/scenario'
import { mockCompactionQueue } from '../fixture-kit/scenarios/compaction'
import type { MockScenario, MockView } from '../fixture-kit/scenarios/types'
import { MODEL, REPO } from '../fixture-kit/workspace'
import type { AppSettings } from '../settings'
import { layoutKey, writeItem } from '../storage'
import {
  useSessionsStore,
  type CompactionUiState,
  type DraftSession,
  type FirstTurnHandoff,
  type SessionSettingsState,
} from '../sessions'

/** Changes to a scenario that its views do not describe. */
export interface SeedOptions {
  /** Queued prompts of the compaction scenario, instead of the view's. */
  queue?: number
  /** The page was reloaded: the transient compaction strip is reconciled. */
  reloaded?: boolean
}

const DRAFT: DraftSession = {
  key: 'draft-mock',
  cwd: REPO,
  permissionMode: 'acceptEdits',
  model: 'sonnet',
  effort: 'high',
}

const APPLIED: SessionSettingsState = {
  applied: {
    model: MODEL,
    effort: 'high',
    ultracode: false,
    ultracodeRequested: false,
    ultracodeAvailable: true,
    ultrathinkAvailable: true,
  },
  loading: false,
  saving: false,
  loaded: true,
  error: null,
}

function viewStatus(view: MockView) {
  return view.status ?? 'active'
}

function processState(view: MockView) {
  const status = viewStatus(view)
  return {
    processStatus: status === 'working' ? ('requesting' as const) : ('idle' as const),
    requesting: view.requesting ?? status === 'working',
    stopping: view.stopping === true,
  }
}

/**
 * A reload drops the transient strip: a durable boundary wins, and a request
 * that never reached one is reconciled to failed.
 */
function compactionAfterReload(view: MockView): CompactionUiState | undefined {
  const hasBoundary = (view.events ?? []).some(
    (event) => event.type === 'system' && event.subtype === 'compact_boundary',
  )
  if (hasBoundary) return undefined
  return { phase: 'failed', queued: false, at: 0, metadata: null }
}

function queueFor(scenario: MockScenario, view: MockView, options: SeedOptions) {
  if (scenario.kind !== 'compaction') return undefined
  return mockCompactionQueue(options.queue ?? view.compactionQueue ?? 0)
}

function liveSession(
  scenario: MockScenario,
  view: MockView,
  options: SeedOptions,
): ScenarioSession | null {
  if (!scenario.meta) return null
  return {
    meta: { ...scenario.meta, status: viewStatus(view) },
    events: view.events ?? [],
    state: processState(view),
    queue: queueFor(scenario, view, options),
    compaction: options.reloaded ? compactionAfterReload(view) : (view.compaction ?? undefined),
    settings: APPLIED,
  }
}

/** The change from one view to the next, or null when it is not an append. */
function change(
  scenario: MockScenario,
  previous: MockView,
  next: MockView,
): SessionChange | null {
  const before = previous.events ?? []
  const after = next.events ?? []
  if (after.length < before.length || before.some((event, index) => event !== after[index])) {
    return null
  }
  const queue = queueFor(scenario, next, {})
  return {
    append: after.slice(before.length),
    status: viewStatus(next),
    ...processState(next),
    compaction: next.compaction ?? null,
    ...(queue ? { queue } : {}),
  }
}

/** The steps that follow `base`: one per view, up to the first that is no append. */
function viewSteps(scenario: MockScenario, base: number): ScenarioStep[] {
  const id = scenario.meta?.id
  if (!id) return []
  const steps: ScenarioStep[] = []
  for (let index = base; index < scenario.views.length - 1; index += 1) {
    const next = scenario.views[index + 1]
    const patch = change(scenario, scenario.views[index], next)
    if (!patch) break
    steps.push({ sessions: { [id]: patch }, data: { error: next.composerError ?? null } })
  }
  return steps
}

/** The draft turns into the first turn of a session, as the app promotes it. */
function promotion(scenario: MockScenario): ScenarioStep[] {
  const meta = scenario.meta
  const view = scenario.views[0]
  if (!meta) return []
  const firstTurn: FirstTurnHandoff = { sessionId: meta.id, cwd: REPO }
  return [
    {
      data: { draft: null, selectedId: meta.id, firstTurn },
      sessions: {
        [meta.id]: {
          append: view.events ?? [],
          status: 'working',
          instanceKey: DRAFT.key,
          ...processState(view),
        },
      },
    },
  ]
}

/** What the scenario before this one changed in the settings, and from what. */
let overridden: { changed: Partial<AppSettings>; before: Partial<AppSettings> } = {
  changed: {},
  before: {},
}

/**
 * The reader's settings stay across scenarios, as they do in the app. A
 * scenario's own overrides last until the next one: they are taken back first,
 * unless the reader has changed that setting since.
 */
function settingsFor(scenario: MockScenario): AppSettings {
  const current = { ...useSessionsStore.getState().settings }
  const record = current as Record<string, unknown>
  for (const [key, value] of Object.entries(overridden.changed)) {
    if (record[key] === value) record[key] = (overridden.before as Record<string, unknown>)[key]
  }
  const changed = scenario.settings ?? {}
  const before: Record<string, unknown> = {}
  for (const key of Object.keys(changed)) before[key] = record[key]
  overridden = { changed, before: before as Partial<AppSettings> }
  return { ...current, ...changed }
}

/** The store records for the scenario, opening on view `base`. */
export function buildSeed(
  scenario: MockScenario,
  base: number,
  options: SeedOptions = {},
): Scenario {
  const view = scenario.views[base] ?? scenario.views[0]
  const settings = settingsFor(scenario)
  const common = { settings, connection: view.connection ?? 'open', filter: view.filter ?? '' }
  switch (scenario.kind) {
    case 'session':
    case 'compaction': {
      const session = liveSession(scenario, view, options)
      const stepped = Object.keys(options).length === 0
      return {
        ...common,
        sessions: session ? [session] : [],
        selectedId: scenario.meta?.id ?? null,
        error: view.composerError ?? null,
        steps: stepped ? viewSteps(scenario, base) : [],
      }
    }
    case 'first-turn': {
      const session = liveSession(scenario, { ...view, events: [] }, options)
      return {
        ...common,
        sessions: session ? [session] : [],
        draft: DRAFT,
        selectedId: null,
        steps: promotion(scenario),
      }
    }
    case 'draft':
      return { ...common, draft: DRAFT }
    case 'states':
      return {
        ...common,
        sessions: (view.sessions ?? []).map((meta) => ({ meta })),
      }
    default:
      return common
  }
}

let opened: { key: string; run: ScenarioRun } | null = null

/**
 * Seed the scenario once per key. A repeat of the same key (React runs an
 * effect twice in development) returns the run it already holds, so
 * `advance()` always reaches the run whose records are in the stores.
 */
export function openMock(
  key: string,
  scenario: MockScenario,
  base: number,
  options: SeedOptions,
): ScenarioRun {
  if (opened?.key === key) return opened.run
  const run = seedScenario(buildSeed(scenario, base, options))
  // Panes read the stored crew choice when they mount.
  writeItem(layoutKey('crewOpen'), String(scenario.showCrew !== false))
  opened = { key, run }
  return run
}
