// Opens the disclosures a scenario starts with. The real session pane takes no
// prop for it, so the gallery clicks the same toggles a reader would. Opening a
// row by hand keeps the row in place, but a scenario start is not a reader: the
// transcript goes to its end once the opened content has rendered, and follows.
import { useEffect, type RefObject } from 'react'
import type { MockScenario } from '../fixture-kit/scenarios/types'

const FIRST_TASK_BRANCH =
  '.task-card .task-toggle:not(.task-prompt-toggle)[aria-expanded="false"]'
const CLOSED_TOOL_GROUPS = '.tool-group-head[aria-expanded="false"]'
const TRANSCRIPT = '.transcript-scroll'
const ATTEMPTS = 8
/** Frames the transcript height must stay the same before it counts as rendered. */
const SETTLE_FRAMES = 10
const SETTLE_ATTEMPTS = 120

function openOnce(panel: HTMLElement, scenario: MockScenario): boolean {
  let found = false
  if (scenario.openFirstTask) {
    const toggle = panel.querySelector<HTMLButtonElement>(FIRST_TASK_BRANCH)
    if (toggle) {
      toggle.click()
      found = true
    }
  }
  if (scenario.openToolGroups) {
    const heads = panel.querySelectorAll<HTMLButtonElement>(CLOSED_TOOL_GROUPS)
    heads.forEach((head) => head.click())
    found = found || heads.length > 0
  }
  return found
}

/**
 * Scroll the transcript to its end until its height stops changing. The scroll
 * events put the view back to following; the opened rows grow over several frames.
 */
function settleAtEnd(panel: () => HTMLElement | null): () => void {
  let frame = 0
  let attempts = 0
  let stable = 0
  let height = -1
  const run = () => {
    const scroller = panel()?.querySelector<HTMLElement>(TRANSCRIPT)
    if (scroller && scroller.clientHeight > 0) {
      scroller.scrollTop = scroller.scrollHeight
      stable = scroller.scrollHeight === height ? stable + 1 : 0
      height = scroller.scrollHeight
    }
    attempts += 1
    if (stable < SETTLE_FRAMES && attempts < SETTLE_ATTEMPTS) {
      frame = requestAnimationFrame(run)
    }
  }
  frame = requestAnimationFrame(run)
  return () => cancelAnimationFrame(frame)
}

/** Click the scenario's disclosures open once the pane has rendered them. */
export function useOpenOnEntry(
  panelRef: RefObject<HTMLElement>,
  scenario: MockScenario,
  mountKey: string,
): void {
  useEffect(() => {
    if (!scenario.openFirstTask && !scenario.openToolGroups) return
    let frame = 0
    let attempts = 0
    let stopSettling = () => {}
    const open = () => {
      const panel = panelRef.current
      if (panel && openOnce(panel, scenario)) {
        stopSettling = settleAtEnd(() => panelRef.current)
        return
      }
      attempts += 1
      if (attempts < ATTEMPTS) frame = requestAnimationFrame(open)
    }
    frame = requestAnimationFrame(open)
    return () => {
      cancelAnimationFrame(frame)
      stopSettling()
    }
  }, [panelRef, scenario, mountKey])
}
