// The gallery's running scenario: which one is open, which view, and the run
// that holds its records in the stores. A later view is an appended step when
// it can be (mounted components stay mounted); any other change seeds again.
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { ScenarioRun } from '../fixture-kit/scenario'
import { MOCK_SCENARIOS } from '../fixture-kit/scenarios'
import type { MockScenario } from '../fixture-kit/scenarios/types'
import { readLocation, writeLocation } from './gallery-location'
import { openMock, type SeedOptions } from './seed'

interface Held {
  run: ScenarioRun
  base: number
  seeds: number
}

const scenarioOf = (id: string): MockScenario =>
  MOCK_SCENARIOS.find((item) => item.id === id) ?? MOCK_SCENARIOS[0]

export interface MockRun {
  scenario: MockScenario
  viewIndex: number
  /** Changes when the scenario's panes have to mount again. */
  mountKey: string
  /** True once the stores hold this scenario; panes mount only then. */
  ready: boolean
  selectScenario: (id: string) => void
  goToView: (index: number) => void
  /** Seed the first view again. */
  reset: () => void
  /** Seed again with options the views do not describe, mounting afresh. */
  reload: (options: SeedOptions) => void
  /** Seed the open view again with options, keeping the panes mounted. */
  reseed: (options: SeedOptions) => void
  /** Apply the scenario's next step; false when there is none. */
  advance: () => boolean
  /** Steps taken since the last seed. */
  step: () => number
}

export function useMockRun(): MockRun {
  const [initial] = useState(() => readLocation(MOCK_SCENARIOS))
  const [scenarioId, setScenarioId] = useState(initial.scenarioId)
  const [viewIndex, setViewIndex] = useState(initial.viewIndex)
  const [remount, setRemount] = useState(0)
  const [readyKey, setReadyKey] = useState<string | null>(null)
  const scenario = scenarioOf(scenarioId)
  const mountKey = `${scenarioId}:${remount}`

  // What the next mount seeds with; set by the handler that causes the mount.
  const pending = useRef<{ base: number; options: SeedOptions }>({
    base: initial.viewIndex,
    options: {},
  })
  const held = useRef<Held | null>(null)
  const options = useRef<SeedOptions>({})

  useLayoutEffect(() => {
    const { base, options: seeded } = pending.current
    held.current = { run: openMock(`${mountKey}/0`, scenarioOf(scenarioId), base, seeded), base, seeds: 0 }
    options.current = seeded
    setReadyKey(mountKey)
  }, [mountKey, scenarioId])

  useLayoutEffect(() => {
    writeLocation(scenario, viewIndex)
  }, [scenario, viewIndex])

  const reseed = useCallback(
    (next: SeedOptions, base = viewIndex) => {
      const current = held.current
      if (!current) return
      const seeds = current.seeds + 1
      const run = openMock(`${mountKey}/${seeds}`, scenario, base, next)
      held.current = { run, base, seeds }
      options.current = next
      setViewIndex(base)
    },
    [mountKey, scenario, viewIndex],
  )

  const goToView = useCallback(
    (index: number) => {
      const current = held.current
      const reachable =
        current !== null &&
        Object.keys(options.current).length === 0 &&
        index >= viewIndex &&
        index - current.base <= current.run.steps
      if (!reachable || !current) {
        reseed({}, index)
        return
      }
      while (current.run.step < index - current.base) current.run.advance()
      setViewIndex(index)
    },
    [reseed, viewIndex],
  )

  const selectScenario = useCallback((id: string) => {
    pending.current = { base: 0, options: {} }
    setScenarioId(id)
    setViewIndex(0)
    setRemount(0)
  }, [])

  const reload = useCallback(
    (next: SeedOptions) => {
      pending.current = { base: viewIndex, options: next }
      setRemount((value) => value + 1)
    },
    [viewIndex],
  )

  return {
    scenario,
    viewIndex,
    mountKey,
    ready: readyKey === mountKey,
    selectScenario,
    goToView,
    reset: () => reseed({}, 0),
    reload,
    reseed: (next) => reseed(next),
    advance: () => held.current?.run.advance() ?? false,
    step: () => held.current?.run.step ?? 0,
  }
}
