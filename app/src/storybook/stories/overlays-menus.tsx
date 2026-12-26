import { useMemo, useState, useRef, useEffect, useLayoutEffect } from 'react'
import { crewOrder } from '../../components/CrewRail'
import { HeaderAgentSelect } from '../../components/HeaderAgentSelect'
import { Tooltip } from '../../components/Tooltip'
import { FinalizingTooltip } from '../../mock/FinalizingTooltip'
import { SB_MODEL, SB_TASK } from '../../fixture-kit/specimens/audit-models'
import { SB_PRIMARY_SESSION } from '../../fixture-kit/specimens/store-records'
import type { Ordered, Story, StoryContext } from './types'
import { afterFrames } from './shared'

function AgentSelectStory({ variant, preview }: StoryContext) {
  const items = useMemo(
    () => (variant === 'no-agents' ? [] : crewOrder(SB_MODEL)),
    [variant],
  )
  const initial = variant === 'branch' ? SB_TASK?.taskId ?? null : null
  const [selected, setSelected] = useState<string | null>(initial)
  const [last, setLast] = useState('main session')
  const [restTrigger, setRestTrigger] = useState('—')
  const [panelMetrics, setPanelMetrics] = useState('—')
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    setSelected(initial)
    setLast(initial ? 'branch selected' : 'main session')
  }, [initial, variant])
  // Capture the trigger before the open effect adds its tint, then measure the
  // portalled panel once placement has settled.
  useLayoutEffect(() => {
    const trigger = rootRef.current?.querySelector<HTMLElement>(
      '.header-agent-trigger',
    )
    if (!trigger) {
      setRestTrigger('no trigger')
      return
    }
    const computed = getComputedStyle(trigger)
    setRestTrigger(
      `fill ${computed.backgroundColor} · border ${computed.borderTopColor}`,
    )
  }, [variant])
  useEffect(() => {
    if (preview || variant === 'no-agents') {
      setPanelMetrics('detail view only')
      return
    }
    return afterFrames(4, () => {
      const panel = document.querySelector<HTMLElement>('.header-agent-pop')
      if (!panel) {
        setPanelMetrics('panel not open')
        return
      }
      const rect = panel.getBoundingClientRect()
      const computed = getComputedStyle(panel)
      setPanelMetrics(
        `${Math.round(rect.width)}px · ${computed.backgroundColor} · border ${computed.borderTopWidth} · shadow ${computed.boxShadow}`,
      )
    })
  }, [preview, variant])
  // The menu is the story. Open it in detail views; previews stay closed so
  // the portal cannot escape an inert card.
  useEffect(() => {
    if (preview || variant === 'no-agents') return
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        rootRef.current
          ?.querySelector<HTMLButtonElement>('.header-agent-trigger')
          ?.click()
      })
    })
    return () => {
      cancelAnimationFrame(outer)
      if (inner) cancelAnimationFrame(inner)
    }
  }, [preview, variant])
  const selectedLabel = selected
    ? SB_TASK?.description ?? 'subagent'
    : 'main session'
  return (
    <div className="sb-agent-story" ref={rootRef}>
      <div className="sb-agent-head">
        <span className="session-title">{SB_PRIMARY_SESSION.title}</span>
        {variant === 'no-agents' ? (
          <span className="sb-agent-empty">selector omitted · no crew items</span>
        ) : (
          <HeaderAgentSelect
            key={variant}
            items={items}
            selectedTaskId={selected}
            sessionStatus="active"
            sessionTitle={SB_PRIMARY_SESSION.title}
            onSelect={(taskId) => {
              setSelected(taskId)
              setLast(taskId ? 'branch selected' : 'main session')
            }}
          />
        )}
      </div>
      <div className="sb-inline-tools">
        <span className="sb-cell-label">current target</span>
        <span className="sb-readout">{selectedLabel}</span>
        <span className="sb-note">
          Last local selection: <span className="sb-readout">{last}</span>
        </span>
      </div>
      <div className="sb-inline-tools">
        <span className="sb-cell-label">trigger at rest</span>
        <span className="sb-readout">{restTrigger}</span>
        <span className="sb-cell-label">open panel</span>
        <span className="sb-readout">{panelMetrics}</span>
      </div>
      <p className="sb-note">
        {variant === 'no-agents'
          ? 'With no crew items the production selector returns null: the header leaves the slot empty instead of rendering a dead trigger.'
          : 'The trigger is flat: transparent fill and border at rest, with hover/open adding only an accent tint. The panel is portalled and fixed at 300px, on the popover surface (#0b1016, 1px #2b3745 border, 3px radius), flips above the trigger when the viewport runs out below, and moves focus to the selected/main option. The detail view opens it on load, and the measurements update from the rendered elements.'}
      </p>
    </div>
  )
}

function TooltipStory({ variant }: StoryContext) {
  const [last, setLast] = useState('—')
  if (variant === 'persistent') {
    return (
      <div className="sb-tooltip-story" data-variant={variant}>
        <div className="sb-tooltip-row">
          <FinalizingTooltip onAction={() => setLast('finalizing')} />
          <span className="sb-cell-label">
            persistent phase status · two lines · stays open
          </span>
        </div>
        <div className="sb-tooltip-readout">
          Last local action: {last} · the persistent bubble is portalled and
          fixed; it never changes this row
        </div>
        <p className="sb-note">
          Idle hints still open on hover or focus only. A loading, listening,
          finalizing or error phase keeps its two-line status bubble open for
          the whole phase; pointer and keyboard interaction keep working but are
          not required. The bubble is supplementary, so the button keeps its
          own accessible name.
        </p>
      </div>
    )
  }
  return (
    <div className="sb-tooltip-story" data-variant={variant}>
      <div className="sb-tooltip-row">
        <Tooltip content="Attach files (8 max; 10 MB per image, 25 MB per file, 40 MB per message)">
          <button
            type="button"
            className="sb-tooltip-icon"
            aria-label="Attach files"
            onClick={() => setLast('attach')}
          >
            +
          </button>
        </Tooltip>
        <span className="sb-cell-label">icon button · hover or focus</span>
      </div>
      <div className="sb-tooltip-row">
        <Tooltip content="Check the exporter entry point before the release build.">
          <span className="sb-tooltip-truncate">
            Check the exporter entry point before the release build.
          </span>
        </Tooltip>
        <span className="sb-cell-label">truncated text · hover</span>
      </div>
      <div className="sb-tooltip-row">
        <Tooltip content="This prompt has already been sent">
          <button
            type="button"
            className="btn sb-tooltip-disabled"
            aria-disabled="true"
            onClick={() => {
              /* visibly disabled; the tooltip explains why */
            }}
          >
            send
          </button>
        </Tooltip>
        <span className="sb-cell-label">
          aria-disabled · focus still opens, click is inert
        </span>
      </div>
      <div className="sb-tooltip-row">
        <Tooltip content="Running">
          <span
            className="sb-tooltip-dot"
            role="img"
            aria-label="Running"
            tabIndex={0}
          />
        </Tooltip>
        <span className="sb-cell-label">status dot · hover or focus</span>
      </div>
      <div className="sb-tooltip-readout">
        last local action: {last} · the bubble is portalled and fixed; it never
        changes this row
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'tooltip',
    order: 180,
    level: 'controls',
    title: 'Tooltip',
    blurb:
      'The one shared supplementary tooltip: a fixed, portalled bubble with a hover delay and immediate keyboard focus. It never changes the anchor, row or panel geometry. A persistent status phase keeps its two-line bubble open.',
    source: 'app/src/components/Tooltip.tsx',
    variants: [
      { id: 'hover-focus', label: 'hover + focus', hint: 'idle hints · delay 380ms · focus immediate' },
      { id: 'persistent', label: 'persistent phase', hint: 'two-line status stays open · fixed, portalled' },
    ],
    layout: 'pad',
    previewHeight: 240,
    canvasHeight: 440,
    notes: [
      'Hover an icon button, a truncated label or a status dot; tab to the icon and the aria-disabled send action.',
      'The bubble prefers the top edge, flips below when the anchor is near the top, and clamps to an 8px viewport margin on both axes.',
      'The tooltip is supplementary. The visible text or aria-label stays the accessible name and aria-describedby points at the bubble only while it is open.',
      'Persistent status phases (loading, listening, finalizing, error) keep the same bubble open for the phase without hover or focus, including the two-line copy. It is still portalled and fixed; pointer and keyboard interaction keep working but are not required.',
      'Escape, blur, pointer leave and a pointer press close an ordinary bubble. A pointer press suppresses the focus-open so a click does not leave a tooltip behind. A persistent bubble ignores those closes until the phase ends.',
      'Only one tooltip can be open at a time, so a focused menu item cannot stack under a hovered sibling.',
      'The send specimen uses aria-disabled so it stays focusable for the tooltip; its click is guarded and inert.',
      'prefers-reduced-motion removes the 120ms opacity transition; position and size do not animate.',
    ],
    behavior: [
      'Hover the icon, truncated label or dot and wait for the 380ms delay.',
      'Tab to the icon, disabled send or dot and the tooltip opens immediately; tab away and it closes.',
      'Press Escape while open to dismiss without moving focus.',
      'Switch to the persistent variant: the two-line finalizing status opens on mount and stays for the phase; interacting with the button does not reflow the row.',
      'The readout records the local attach click; the aria-disabled send never records an action.',
    ],
    accessibility: [
      'The accessible name remains visible text or aria-label; the tooltip never replaces it.',
      'role="tooltip" with aria-describedby only while open; the description id disappears with the bubble.',
      'Hover and keyboard focus both open; Escape, blur and pointer leave close an ordinary bubble.',
      'A persistent status bubble uses aria-live (assertive for error, polite otherwise) and stays supplementary to the button name.',
      'aria-hidden decorations get the visual tooltip without a dangling description.',
      'No native title attribute is used anywhere in the app, mock gallery or storybook chrome.',
    ],
    usedIn: [
      { label: 'Every icon button and truncated label' },
      { label: 'Dictation phases', href: '#/controls/dictation-control' },
      { label: 'SessionView header', href: '#/views/session-view' },
      { label: 'Composer', href: '#/composites/composer' },
      { label: 'Queue panel', href: '#/controls/queue-panel' },
    ],
    render: (context) => <TooltipStory {...context} />,
  },
  {
    id: 'header-agent-select',
    order: 190,
    level: 'controls',
    title: 'HeaderAgentSelect',
    blurb:
      'The title-adjacent agent dropdown: main plus every crew task, the running count on main, the selected agent on a branch, a trigger that is transparent at rest, and a 300px portalled panel on the popover surface (#0b1016, 1px #2b3745 border, 3px radius) that flips and clamps.',
    source: 'app/src/components/HeaderAgentSelect.tsx',
    variants: [
      { id: 'main', label: 'main selected' },
      { id: 'branch', label: 'branch selected' },
      { id: 'no-agents', label: 'no agents' },
    ],
    layout: 'pad',
    previewHeight: 220,
    canvasHeight: 440,
    notes: [
      'This is the only agent selector in the header; it swaps the branch rather than re-listing the crew rail.',
      'The trigger label is the running count on main and the selected agent description on a branch.',
      'The trigger is flat: transparent fill and border at rest; hover and open add only an accent tint.',
      'The panel is portalled and fixed at 300px, on the popover surface (#0b1016, 1px #2b3745 border, 3px radius). Rows are light text and tint on hover or selection.',
      'It aligns to the trigger, flips above when needed and clamps to an 8px viewport margin.',
      'With no crew items the production component returns null, so the header leaves the slot empty.',
      'The detail view opens the menu automatically; previews stay closed so a portal cannot escape an inert card. The story prints the measured trigger fill and open-panel width, fill, border and shadow from the rendered elements.',
    ],
    behavior: [
      'Click the trigger or press Enter/Space to open; Arrow Down/Up opens and moves focus, Escape closes and returns it.',
      'Selecting a row records the target locally. The menu focuses the selected/main option on open.',
      'Switch variants to see main, branch and the omitted no-agents state.',
    ],
    accessibility: [
      'The trigger is a button with aria-haspopup="dialog", aria-expanded and aria-controls.',
      'The panel is a labelled dialog containing a labelled listbox of options with aria-selected.',
      'Arrow keys, Home and End move through options; Tab and Escape close.',
    ],
    usedIn: [
      { label: 'SessionView main header', href: '#/views/session-view' },
      { label: 'Subagent branch header', href: '#/views/session-view' },
    ],
    render: (context) => <AgentSelectStory {...context} />,
  },
]
