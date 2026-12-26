import type { ReactNode, RefObject } from 'react'
import { bandStatusWord } from './classify'
import type { BandTone, BlockStatus, MessageRole } from './types'

const ROLES: MessageRole[] = ['user', 'assistant']

const TONES: BandTone[] = [
  'shell',
  'file',
  'search',
  'agent',
  'web',
  'other',
  'image',
  'document',
  'thinking',
  'hand-back',
]

const STATUSES: BlockStatus[] = [
  'running',
  'completed',
  'failed',
  'queued',
  'async',
]

function LegendSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="session-minimap-legend-section">
      <span className="session-minimap-legend-title">{title}</span>
      <div className="session-minimap-legend-items">{children}</div>
    </div>
  )
}

/** The hover legend. The viewport hook writes the foot line while scrolling. */
export function MinimapLegend({
  panelRef,
  footRef,
}: {
  panelRef: RefObject<HTMLDivElement>
  footRef: RefObject<HTMLDivElement>
}) {
  return (
    <div className="session-minimap-legend" ref={panelRef} aria-hidden="true">
      <LegendSection title="turn fill">
        {ROLES.map((role) => (
          <span key={role}>
            <i className={`mm-message is-${role}`} />
            {role}
          </span>
        ))}
      </LegendSection>
      <LegendSection title="type · band">
        {TONES.map((tone) => (
          <span key={tone}>
            <i className={`mm-swatch is-${tone}`} />
            {tone}
          </span>
        ))}
      </LegendSection>
      <LegendSection title="status · 2px edge">
        {STATUSES.map((status) => (
          <span key={status}>
            <i className={`mm-edge is-${status}`} />
            {bandStatusWord(status)}
          </span>
        ))}
      </LegendSection>
      <div className="session-minimap-legend-foot" ref={footRef} />
    </div>
  )
}
