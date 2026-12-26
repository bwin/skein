import { useState, useRef, useEffect } from 'react'
import type { ContextMeter } from '../../model'
import type { SessionStatus } from '../../sessions'
import { ContextStatus } from '../../components/ContextStatus'
import { SB_CONTEXT } from '../../fixture-kit/specimens/surfaces'
import { SB_PRIMARY_SESSION } from '../../fixture-kit/specimens/store-records'
import type { Ordered, Story, StoryContext } from './types'

const CONTEXT_STATES: {
  id: string
  label: string
  context: ContextMeter
  status: SessionStatus
  requesting: boolean
}[] = [
  {
    id: 'normal',
    label: 'normal · 124k / 200k · active',
    context: SB_CONTEXT,
    status: 'active',
    requesting: false,
  },
  {
    id: 'warn',
    label: 'warn · 168k / 200k · working',
    context: {
      used: 168_000,
      window: 200_000,
      percent: 84,
      model: SB_PRIMARY_SESSION.model,
    },
    status: 'working',
    requesting: true,
  },
  {
    id: 'over',
    label: 'over · 196k / 200k · working',
    context: {
      used: 196_000,
      window: 200_000,
      percent: 98,
      model: SB_PRIMARY_SESSION.model,
    },
    status: 'working',
    requesting: true,
  },
  {
    id: 'unknown',
    label: 'unknown · no request yet · on disk',
    context: { used: null, window: null, percent: null, model: null },
    status: 'idle',
    requesting: false,
  },
]

function ContextStatusStory({ variant, preview }: StoryContext) {
  const [last, setLast] = useState('none yet')
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    setLast('none yet')
    if (variant !== 'popover' || preview) return
    let inner = 0
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => {
        rootRef.current
          ?.querySelector<HTMLButtonElement>('.context-status')
          ?.focus()
      })
    })
    return () => {
      cancelAnimationFrame(outer)
      if (inner) cancelAnimationFrame(inner)
    }
  }, [preview, variant])
  const compact = variant === 'compact'
  const popover = variant === 'popover'
  if (compact) {
    return (
      <div className="sb-context-status-story" ref={rootRef}>
        <div className="sb-compact-context">
          <ContextStatus
            context={SB_CONTEXT}
            status="active"
            stopping={false}
            requesting={false}
            sessionTitle={SB_PRIMARY_SESSION.title}
            appliedModel={SB_PRIMARY_SESSION.model}
            appliedEffort="high"
            onCompact={() => setLast('compact requested')}
          />
          <span className="sb-note">
            44px compact bar · 18px ring around the status dot
          </span>
        </div>
        <div className="sb-context-status-copy">
          <span className="sb-cell-label">
            compact action: <span className="sb-readout">{last}</span>
          </span>
          <span className="sb-note">
            Hover or focus the ring for the portalled popover. The compact action
            records locally; no /compact is sent.
          </span>
        </div>
      </div>
    )
  }
  if (popover) {
    return (
      <div className="sb-context-status-story is-popover" ref={rootRef}>
        <div className="sb-context-status-popover-row">
          <ContextStatus
            context={SB_CONTEXT}
            status="active"
            stopping={false}
            requesting={false}
            sessionTitle={SB_PRIMARY_SESSION.title}
            appliedModel={SB_PRIMARY_SESSION.model}
            appliedEffort="high"
            onCompact={() => setLast('compact requested')}
          />
          <div className="sb-context-status-copy">
            <span className="sb-cell-label">popover open · 124k / 200k</span>
            <span className="sb-note">
              Status, used/window/percent, session title, model, effort and the
              compact action. The panel is portalled and fixed, so no transcript
              row moves.
            </span>
          </div>
        </div>
        <div className="sb-inline-tools">
          <span className="sb-cell-label">
            compact action: <span className="sb-readout">{last}</span>
          </span>
          <span className="sb-note">Escape closes and returns focus.</span>
        </div>
      </div>
    )
  }
  return (
    <div className="sb-context-status-story" ref={rootRef}>
      <div className="sb-context-status-grid">
        {CONTEXT_STATES.map((item) => (
          <div className="sb-context-status-cell" key={item.id}>
            <ContextStatus
              context={item.context}
              status={item.status}
              stopping={false}
              requesting={item.requesting}
              sessionTitle={SB_PRIMARY_SESSION.title}
              appliedModel={SB_PRIMARY_SESSION.model}
              appliedEffort="high"
              onCompact={() => setLast(item.id)}
            />
            <div className="sb-context-status-copy">
              <span className="sb-cell-label">{item.label}</span>
              <span className="sb-note">hover or focus for details</span>
            </div>
          </div>
        ))}
      </div>
      <div className="sb-inline-tools">
        <span className="sb-cell-label">
          last compact action: <span className="sb-readout">{last}</span>
        </span>
        <span className="sb-note">
          Warn is above 150k used; over is at or above 95%.
        </span>
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'context-status',
    order: 200,
    level: 'controls',
    title: 'ContextStatus',
    blurb:
      'The 18px context ring around the composer status dot, in normal/warn/over/unknown states, with the portalled status, usage, session, model, effort and compact popover.',
    source: 'app/src/components/ContextStatus.tsx',
    variants: [
      { id: 'states', label: 'all states' },
      { id: 'popover', label: 'popover open' },
      { id: 'compact', label: 'compact bar' },
    ],
    layout: 'pad',
    previewHeight: 220,
    canvasHeight: 400,
    notes: [
      'The ring reports prompt tokens from the last request; the centre dot still carries the session status.',
      'Normal is up to 150k used; warn is above 150k; over is percent ≥ 95 or used ≥ window; unknown is missing used/window.',
      'The popover shows status, used/window/percent, session title, model and effort. It is portalled and fixed, so no transcript or composer row moves.',
      'The compact action says “Run /compact” where it runs at once, and “Put /compact in the composer” where it only writes the command into the prompt. The story records it locally.',
      'The composer shows it once. It lies over an empty slot in the 44px bar or in the action row and slides from one to the other while the card folds; an open popover goes along.',
    ],
    behavior: [
      'Hover or focus shows the popover and leaves focus where it is; a click, Enter or an arrow key pins it and moves focus into it. Escape or an outside click closes it and returns focus.',
      'The popover-open variant focuses the ring on load in detail views; previews stay closed.',
      'Press compact in the popover to record a local action.',
    ],
    accessibility: [
      'The ring is a button with aria-haspopup="dialog" and a label that spells out used, window, percent and session status.',
      'The popover is a labelled dialog; Tab and Shift+Tab wrap between the ring and its controls.',
      'The status dot is aria-hidden because the popover and label carry the state words.',
    ],
    usedIn: [
      { label: 'Composer compact bar', href: '#/composites/composer' },
      { label: 'Composer action row', href: '#/composites/composer' },
      { label: 'ComposerDock', href: '#/composites/composer-dock' },
    ],
    render: (context) => <ContextStatusStory {...context} />,
  },
]
