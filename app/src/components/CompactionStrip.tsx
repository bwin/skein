import type { CompactionPhase } from '../sessions'

const PHASE_TEXT: Record<CompactionPhase, string> = {
  requested: 'Compaction requested',
  working: 'Compacting conversation',
  done: 'Context compacted',
  failed: 'Compaction did not complete',
}

interface CompactionStripProps {
  phase: CompactionPhase
  /** App-side prompts with state `queued`. Sending/failed rows are not counted. */
  queued: number
}

/**
 * One transient line above the composer card. It explains why held prompts
 * are waiting without inventing a percentage or a stage count. The durable
 * numbers live in the transcript seam; this strip is only the immediate
 * composer-side state.
 */
export function CompactionStrip({ phase, queued }: CompactionStripProps) {
  let note: string
  if (phase === 'working') {
    note =
      queued > 0
        ? `${queued} queued · waits for compaction`
        : 'summarising older turns'
  } else if (phase === 'requested') {
    note =
      queued > 0
        ? `${queued} queued · waits for the turn to finish`
        : 'the next turn compacts older context'
  } else if (phase === 'done') {
    note = 'older turns summarised · transcript kept'
  } else {
    note = 'the turn ended without a compact boundary'
  }

  return (
    <div
      className={`composer-compaction is-${phase}`}
      data-compaction-strip={phase}
      data-compaction-queued={queued}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label={`${PHASE_TEXT[phase]}. ${note}`}
    >
      <span className="composer-compaction-dot" aria-hidden="true" />
      <span className="composer-compaction-text">{PHASE_TEXT[phase]}</span>{' '}
      <span className="composer-compaction-note">{note}</span>
      {phase === 'working' ? (
        <span className="composer-compaction-bar" aria-hidden="true">
          <i />
        </span>
      ) : null}
    </div>
  )
}

export default CompactionStrip
