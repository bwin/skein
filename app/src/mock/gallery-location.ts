// The gallery's address: `?mock=1&scenario=<id>&view=<id>`. A reload or a shared
// link opens the same scenario and view. The mode itself (`mock=1`) is read in
// `main.tsx`; only the gallery's own two parameters are read here.
import type { MockScenario } from '../fixture-kit/scenarios/types'

export interface GalleryLocation {
  scenarioId: string
  viewIndex: number
}

export function readLocation(scenarios: MockScenario[]): GalleryLocation {
  const params = new URLSearchParams(window.location.search)
  const scenario =
    scenarios.find((item) => item.id === params.get('scenario')) ?? scenarios[0]
  const viewIndex = scenario.views.findIndex((item) => item.id === params.get('view'))
  return { scenarioId: scenario.id, viewIndex: Math.max(0, viewIndex) }
}

export function writeLocation(scenario: MockScenario, viewIndex: number): void {
  const url = new URL(window.location.href)
  url.searchParams.set('scenario', scenario.id)
  url.searchParams.set('view', (scenario.views[viewIndex] ?? scenario.views[0]).id)
  if (url.href !== window.location.href) window.history.replaceState(null, '', url)
}
