import { Fragment, type ReactNode } from 'react'
import type { CompactionMetadata } from '../model'
import { formatDuration, formatPercentNumber, formatTokens } from '../format'
import { useAnchoredDisclosure } from '../ui/useAnchoredDisclosure'
import { DisclosureHead } from './ui/DisclosureHead'

export type CompactionPhase = 'requested' | 'working' | 'done' | 'failed'

const PHASE_TITLE: Record<CompactionPhase, string> = {
  requested: 'Compaction requested',
  working: 'Compacting conversation',
  done: 'Context compacted',
  failed: 'Compaction did not complete',
}

const PHASE_NOTE: Record<CompactionPhase, string> = {
  requested:
    'The next turn will compact older context before it runs. The full transcript stays visible and the composer stays available.',
  working:
    'Older turns are being summarised. A summary is being written; no progress percentage is available. Queued prompts wait.',
  done:
    'Older turns were summarised into a compact summary. The full transcript stays visible; later turns continue from the summary.',
  failed:
    'The turn ended without a compact boundary, so the context is unchanged. Run /compact again if you still want to compact.',
}

interface CompactionSeamProps {
  phase: CompactionPhase
  /** Present only on the durable boundary; optimistic phases carry none. */
  metadata?: CompactionMetadata | null
  /** Last real prompt-token count, shown with a tilde before the boundary. */
  contextTokens?: number | null
  /** App-side prompts waiting behind the compaction. */
  queued?: number
}

/** What became of the summary, folded under the numbers. */
function SeamDetails({
  postTokens,
  cumulative,
}: {
  postTokens: number
  /** Dropped over all compactions; null when it says nothing new. */
  cumulative: number | null
}) {
  const { open, mounted, toggle, anchorRef, bodyId, bodyProps } =
    useAnchoredDisclosure<HTMLDivElement>()
  return (
    <div className="compaction-seam-details" ref={anchorRef}>
      <DisclosureHead
        open={open}
        bodyId={bodyId}
        onToggle={toggle}
        chevron="compaction"
        chevronAt="start"
        className="compaction-seam-summary"
      >
        summary preserved · {formatTokens(postTokens)} tokens
      </DisclosureHead>
      {mounted ? (
        <div {...bodyProps}>
          <p>
            The compacted summary opens the next turn. This seam stays in the
            transcript as the boundary; the summary text is not duplicated here.
          </p>
          {cumulative !== null ? (
            <p>
              Cumulative dropped across compactions: {formatTokens(cumulative)}{' '}
              tokens.
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

/**
 * The durable compaction boundary and the short-lived manual states that lead
 * to it. The seam is deliberately part of the transcript: the numbers live
 * here, not in the composer strip or the minimap. Unknown metadata is rendered
 * as an em dash or omitted, never filled in from the pre-compaction meter.
 */
export function CompactionSeam({
  phase,
  metadata = null,
  contextTokens = null,
  queued = 0,
}: CompactionSeamProps) {
  const trigger =
    phase === 'requested' || phase === 'working' || phase === 'failed'
      ? 'manual'
      : metadata?.trigger ?? '—'
  const pre = metadata?.preTokens ?? null
  const post = metadata?.postTokens ?? null
  const localDropped =
    pre !== null && post !== null && pre >= post ? pre - post : null
  const dropped = localDropped ?? metadata?.cumulativeDroppedTokens ?? null
  const droppedPercent =
    localDropped !== null && pre !== null && pre > 0
      ? (localDropped / pre) * 100
      : null

  const metaItems: ReactNode[] = []
  if (phase === 'done') {
    metaItems.push(
      <span key="pre">
        <b>{pre === null ? '—' : formatTokens(pre)}</b> in
      </span>,
    )
    metaItems.push(
      <span key="post">
        <b>{post === null ? '—' : formatTokens(post)}</b> out
      </span>,
    )
    if (dropped !== null && localDropped !== null) {
      metaItems.push(
        <span key="dropped" className="is-done">
          <b>{formatTokens(dropped)}</b> dropped
          {droppedPercent === null
            ? null
            : ` · ${formatPercentNumber(droppedPercent)}%`}
        </span>,
      )
    } else if (dropped !== null) {
      // Only the CLI's cumulative figure exists; do not divide it by this
      // boundary's pre-token count as if it were local.
      metaItems.push(
        <span key="cumulative" className="is-done">
          <b>{formatTokens(dropped)}</b> dropped
        </span>,
      )
    }
    if (metadata?.durationMs !== null && metadata?.durationMs !== undefined) {
      metaItems.push(
        <span key="duration">{formatDuration(metadata.durationMs)}</span>,
      )
    }
    if (metadata?.precomputed === true) {
      metaItems.push(<span key="precomputed">precomputed</span>)
    }
  } else {
    if (contextTokens !== null) {
      metaItems.push(
        <span key="context">
          <b>~{formatTokens(contextTokens)}</b> last context
        </span>,
      )
    }
    if (queued > 0) {
      metaItems.push(
        <span key="queued">
          {queued} queued
        </span>,
      )
    }
    if (phase === 'failed') {
      metaItems.push(<span key="unchanged">context unchanged</span>)
    }
  }

  const cumulative = metadata?.cumulativeDroppedTokens ?? null
  const showDetails = phase === 'done' && post !== null

  return (
    <section
      className={`compaction-seam is-${phase}`}
      data-mm-kind="seam"
      data-compaction-seam={phase}
      data-compaction-trigger={trigger}
      data-compaction-pre={pre === null ? undefined : String(pre)}
      data-compaction-post={post === null ? undefined : String(post)}
      data-compaction-duration={
        metadata?.durationMs === null || metadata?.durationMs === undefined
          ? undefined
          : String(metadata.durationMs)
      }
      aria-label={`Context compaction: ${PHASE_TITLE[phase]}`}
    >
      <div className="compaction-seam-rail" aria-hidden="true">
        <span className="compaction-seam-node" />
      </div>
      <div className="compaction-seam-body">
        <div className="compaction-seam-kicker">
          <span className="compaction-seam-dot" aria-hidden="true" />
          <span>context</span>{' '}
          <span className="compaction-seam-sep" aria-hidden="true">
            ·
          </span>{' '}
          <span className="compaction-seam-trigger">{trigger}</span>
        </div>

        <h3 className="compaction-seam-title">{PHASE_TITLE[phase]}</h3>
        <p className="compaction-seam-note">{PHASE_NOTE[phase]}</p>

        {phase === 'working' ? (
          <div className="compaction-seam-meter" aria-hidden="true">
            <i />
          </div>
        ) : null}

        {metaItems.length > 0 ? (
          <div className="compaction-seam-meta">
            {metaItems.map((item, index) => (
              <Fragment key={index}>
                {index > 0 ? (
                  <>
                    {' '}
                    <span className="compaction-seam-sep" aria-hidden="true">
                      ·
                    </span>{' '}
                  </>
                ) : null}
                {item}
              </Fragment>
            ))}
          </div>
        ) : null}

        {showDetails ? (
          <SeamDetails
            postTokens={post}
            cumulative={cumulative !== localDropped ? cumulative : null}
          />
        ) : null}
      </div>
    </section>
  )
}
