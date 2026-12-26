import { useLayoutEffect, useRef } from 'react'
import { MOCK_GROUPS, MOCK_SCENARIOS } from '../fixture-kit/scenarios'
import type { MockScenario } from '../fixture-kit/scenarios/types'
import type { MockRun } from './useMockRun'

/** The scenarios whose text matches the query; all of them for an empty one. */
export function filterScenarios(query: string): MockScenario[] {
  const text = query.trim().toLowerCase()
  if (!text) return MOCK_SCENARIOS
  return MOCK_SCENARIOS.filter((item) =>
    [item.title, item.blurb, item.group, item.kind, item.id]
      .join('\n')
      .toLowerCase()
      .includes(text),
  )
}

/**
 * Scrolls every scrolling ancestor of the card just far enough to show it. It
 * sets offsets itself: `scrollIntoView` would also move the page and the
 * focus ring's surroundings.
 */
function revealCard(card: HTMLElement, stop: HTMLElement): void {
  for (let node = card.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node)
    const x = /(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth
    const y = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight
    if (x || y) {
      const box = node.getBoundingClientRect()
      const at = card.getBoundingClientRect()
      if (x) {
        if (at.left < box.left) node.scrollLeft -= box.left - at.left
        else if (at.right > box.right) node.scrollLeft += at.right - box.right
      }
      if (y) {
        if (at.top < box.top) node.scrollTop -= box.top - at.top
        else if (at.bottom > box.bottom) node.scrollTop += at.bottom - box.bottom
      }
    }
    if (node === stop) return
  }
}

interface RailProps {
  run: MockRun
  filter: string
  onFilter: (filter: string) => void
}

/** The list of scenarios, with a filter that never changes the open one. */
export function MockRail({ run, filter, onFilter }: RailProps) {
  const query = filter.trim()
  const shown = filterScenarios(filter)
  const groups = MOCK_GROUPS.map((group) => ({
    group,
    items: shown.filter((item) => item.group === group),
  })).filter((group) => group.items.length > 0)

  const rail = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const root = rail.current
    const card = root?.querySelector<HTMLElement>('.mock-scenario.is-active')
    if (root && card) revealCard(card, root)
  }, [run.scenario.id])

  return (
    <aside className="mock-rail" aria-label="Mock scenarios" ref={rail}>
      <div className="mock-rail-head">
        <div className="session-rail-title">scenarios</div>
        <div className="session-rail-sub">real components · mock data</div>
      </div>

      <div className="session-filter mock-rail-filter">
        <input
          type="search"
          value={filter}
          placeholder="filter scenarios…"
          spellCheck={false}
          aria-label="Filter mock scenarios"
          onChange={(event) => onFilter(event.currentTarget.value)}
        />
        {query ? (
          <span className="mock-rail-count" aria-live="polite">
            {shown.length} of {MOCK_SCENARIOS.length}
          </span>
        ) : null}
        {filter ? (
          <button type="button" className="text-button" onClick={() => onFilter('')}>
            clear
          </button>
        ) : null}
      </div>

      <nav className="mock-scenarios">
        {groups.length === 0 ? (
          <div className="mock-scenarios-empty" role="status">
            No mock scenarios match.
          </div>
        ) : (
          groups.map(({ group, items }) => (
            <div className="mock-scenario-group" key={group}>
              <div className="mock-group-label">{group}</div>
              {items.map((item) => {
                const active = item.id === run.scenario.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`mock-scenario${active ? ' is-active' : ''}`}
                    aria-current={active ? 'page' : undefined}
                    data-scenario={item.id}
                    onClick={() => run.selectScenario(item.id)}
                  >
                    <span className="mock-scenario-kicker">
                      {String(MOCK_SCENARIOS.indexOf(item) + 1).padStart(2, '0')} · {item.kind}
                    </span>
                    <span className="mock-scenario-title">{item.title}</span>
                    <span className="mock-scenario-blurb">{item.blurb}</span>
                  </button>
                )
              })}
            </div>
          ))
        )}
      </nav>

      <div className="mock-rail-foot">
        <span className="mock-foot-dot" />
        <span>no api · no model calls · $0</span>
      </div>
    </aside>
  )
}
