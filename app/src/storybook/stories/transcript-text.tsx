import { useRef } from 'react'
import type { Entry, TextEntry } from '../../model'
import type { CompactionPhase } from '../../sessions'
import { CompactionSeam } from '../../components/CompactionSeam'
import { CompactionStrip } from '../../components/CompactionStrip'
import { SessionMinimap } from '../../components/SessionMinimap'
import { TextEntryView, Transcript } from '../../components/Transcript'
import { SB_LONG_PROMPT_ENTRY, SB_CLAMPED_LIST_ENTRY } from '../../fixture-kit/specimens/prompts'
import { SB_ASSISTANT_ENTRY, SB_ATTACHMENT_ENTRY, SB_QUEUED_ENTRY, SB_PAUSED_QUEUED_ENTRY, SB_PROMPT_ENTRY } from '../../fixture-kit/specimens/audit-models'
import { SB_COMPACTION_MODEL } from '../../fixture-kit/specimens/turns'
import { COMPACTION_AUTO as SB_COMPACTION_AUTO_METADATA, COMPACTION_MANUAL as SB_COMPACTION_METADATA } from '../../fixture-kit/shared'
import type { Ordered, Story, StoryContext } from './types'

function textEntry(entry: Entry | undefined): TextEntry | null {
  return entry?.kind === 'text' ? entry : null
}

function TextEntryStory({ variant }: StoryContext) {
  const entry =
    variant === 'long'
      ? SB_LONG_PROMPT_ENTRY
      : variant === 'clamped-list'
        ? SB_CLAMPED_LIST_ENTRY
        : variant === 'assistant'
          ? textEntry(SB_ASSISTANT_ENTRY)
          : variant === 'attachments'
            ? textEntry(SB_ATTACHMENT_ENTRY)
            : variant === 'queued'
              ? textEntry(SB_QUEUED_ENTRY)
              : variant === 'paused'
                ? textEntry(SB_PAUSED_QUEUED_ENTRY)
                : textEntry(SB_PROMPT_ENTRY)
  if (!entry) return <div className="sb-note">Fixture entry is unavailable.</div>
  return (
    <div className="sb-entry-story">
      <TextEntryView entry={entry} />
      <p className="sb-note">
        User prompts are left-aligned in the content column with a right gutter
        and 2px rule. Messages longer than four lines clamp to three lines, with
        a sticky EXPAND / COLLAPSE control in the gutter and an aria-hidden …
        at the clamp edge; queued prompts keep the queue badge there too.
      </p>
    </div>
  )
}

const COMPACTION_PHASE_BY_VARIANT: Record<string, CompactionPhase> = {
  requested: 'requested',
  working: 'working',
  done: 'done',
  failed: 'failed',
  auto: 'done',
  missing: 'done',
}

function CompactionStory({ variant }: StoryContext) {
  const ref = useRef<HTMLElement | null>(null)

  if (variant === 'transcript') {
    return (
      <div className="sb-minimap-story">
        <div className="session-transcript-pane">
          <main className="transcript-scroll sb-minimap-scroll" ref={ref}>
            <Transcript model={SB_COMPACTION_MODEL} onFocus={() => {}} />
          </main>
          <SessionMinimap scrollerRef={ref} />
        </div>
        <p className="sb-note">
          The transcript renders the real `system/compact_boundary` seam. The
          minimap reads `data-compaction-post` from the same seam and draws only
          the plain 1px orange horizontal line. Hover or focus the line’s
          invisible hit for the shared tooltip with the real summary/post
          tokens, trigger, pre in → post out and duration; there is no label,
          diamond, glow or percentage, and no separate mock map.
        </p>
      </div>
    )
  }

  if (variant === 'queues') {
    return (
      <div className="sb-compaction-queues">
        {[0, 1, 8].map((queued) => (
          <div className="sb-compaction-card" key={queued}>
            <span className="sb-cell-label">requested · {queued} queued</span>
            <CompactionStrip phase="requested" queued={queued} />
          </div>
        ))}
        <p className="sb-note">
          The strip counts only prompts in `queued`; a sending `/compact` is the
          turn itself and a failed row belongs to the queue panel.
        </p>
      </div>
    )
  }

  const phase = COMPACTION_PHASE_BY_VARIANT[variant] ?? 'done'
  const missing = variant === 'missing'
  const auto = variant === 'auto'
  const queued = phase === 'requested' ? 1 : phase === 'working' ? 2 : 0

  return (
    <div className="sb-compaction-story">
      <div className="sb-compaction-card">
        <span className="sb-cell-label">
          CompactionSeam · {missing ? 'missing metadata' : phase}
        </span>
        <CompactionSeam
          phase={phase}
          metadata={
            missing
              ? null
              : auto
                ? SB_COMPACTION_AUTO_METADATA
                : SB_COMPACTION_METADATA
          }
          contextTokens={phase === 'done' ? null : 182_400}
          queued={queued}
        />
      </div>
      <div className="sb-compaction-card">
        <span className="sb-cell-label">
          CompactionStrip · {auto ? 'absent' : phase}
        </span>
        {auto ? (
          <p className="sb-note">
            Automatic compaction has no pre-boundary request, so only the
            durable seam is shown. No strip is mounted above the composer.
          </p>
        ) : (
          <CompactionStrip phase={phase} queued={queued} />
        )}
        {missing ? (
          <p className="sb-note">
            Missing metadata keeps em dashes in the seam and does not borrow the
            context meter or draw a post-token fold tooltip.
          </p>
        ) : null}
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'compaction',
    order: 270,
    level: 'composites',
    title: 'Compaction',
    blurb:
      'The real context-compaction surfaces: the durable transcript seam with real pre/post tokens, the transient composer strip for requested/working/done/failed, queue counts, missing metadata and the minimap fold line with its tooltip. No fake percentage and no transcript veil.',
    source:
      'app/src/components/CompactionSeam.tsx · app/src/components/CompactionStrip.tsx',
    variants: [
      { id: 'done', label: 'done seam' },
      { id: 'requested', label: 'requested' },
      { id: 'working', label: 'working' },
      { id: 'failed', label: 'failed' },
      { id: 'auto', label: 'auto · seam only' },
      { id: 'missing', label: 'missing metadata' },
      { id: 'queues', label: 'queue 0/1/8' },
      { id: 'transcript', label: 'transcript + fold' },
    ],
    layout: 'pad',
    previewHeight: 320,
    canvasHeight: 760,
    notes: [
      'The durable seam is transcript content: real `trigger`, `preTokens`, `postTokens`, dropped tokens, duration and `precomputed` only when the event carried them.',
      'A manual `/compact` shows an optimistic trailing seam and a strip above the composer; the durable boundary replaces the trailing seam in the same update.',
      'Automatic compaction has no pre-boundary request, so only the done seam is rendered — never a fabricated strip.',
      'Missing metadata keeps the em dash; the seam never borrows the pre-compaction context meter.',
      'The strip counts only queued prompts. A sending `/compact` is the turn itself; failed rows stay in the queue panel.',
      'The minimap fold is only the plain 1px orange horizontal line. Hover or focus its invisible hit for the shared tooltip: `summary <post> tokens · trigger · <pre> in → <post> out · duration`. No label, diamond or glow is painted; missing fields are omitted, never invented.',
      'The transcript variant builds from `system/compact_boundary` fixture events, so the seam and fold use the same parser as the live session.',
    ],
    behavior: [
      'Switch variants to inspect requested, working, done, failed, automatic and missing-metadata specimens.',
      'Queue variants show the strip at 0, 1 and 8 queued prompts.',
      'The transcript variant scrolls; the fold line stays outside the transcript flow and does not reflow it. Hover or focus the line’s hit to read the shared tooltip.',
    ],
    accessibility: [
      'The seam is a labelled section; the phase text and metadata are real text.',
      'The strip is a polite live status with an aria-label that repeats the phase and queue note.',
      'The painted map page is aria-hidden; the fold hit is a focusable, labelled control and the transcript scroller remains the accessible reading surface.',
    ],
    usedIn: [
      { label: 'SessionView', href: '#/views/session-view' },
      { label: 'Mock gallery · compaction' },
    ],
    render: (context) => <CompactionStory {...context} />,
  },
  {
    id: 'text-entry',
    order: 280,
    level: 'composites',
    title: 'TextEntryView',
    blurb:
      'The transcript text block for user and assistant turns. User prompts are left-aligned beside a right gutter and rule; long messages clamp to three lines with a sticky EXPAND / COLLAPSE control and a decorative … at the cut.',
    source: 'app/src/components/transcript/TextEntryView.tsx',
    variants: [
      { id: 'prompt', label: 'user prompt' },
      { id: 'long', label: 'long prompt' },
      { id: 'clamped-list', label: 'clamped · list' },
      { id: 'assistant', label: 'assistant' },
      { id: 'attachments', label: 'attachments' },
      { id: 'queued', label: 'queued' },
      { id: 'paused', label: 'queued · paused' },
    ],
    layout: 'pad',
    previewHeight: 230,
    canvasHeight: 460,
    notes: [
      'User prompt text is left-aligned in the content column; the right gutter holds the role, queue badge and expand toggle.',
      'The 2px quote rule belongs to the content wrapper and spans the prose and attachments.',
      'Messages longer than four lines clamp to three lines; the EXPAND / COLLAPSE control stays sticky in the gutter.',
      'The clamp edge carries an absolutely positioned, aria-hidden … only while the body has is-clamped. It sits inside the content column and never adds a line or moves the box, toggle or right rule.',
      'The long prompt variant exceeds four lines at 1200, 800 and 480 so the clamp and toggle are visible; the short prompt remains the default.',
      'The clamped-list variant stacks paragraphs, a Markdown list and one unbroken token under the same measured clamp.',
      'Expanding removes the … entirely; the full Markdown stays mounted underneath and the block keeps its normal spacing.',
      'Attachments render inside the same user block, below the text.',
      'Queue state is stamped in the right gutter, not in a separate row.',
      'The paused variant keeps the queued event’s optimistic row and stamps a dashed PAUSED badge; resume/sending/failed keep their own badges.',
    ],
    behavior: [
      'EXPAND / COLLAPSE toggles the full message in place; the clamp is a max-height box, not a second rendering.',
      'The decorative … appears exactly once only while collapsed and actually truncated; it disappears on expand.',
      'Static transcript content; queued is the only local-state specimen.',
    ],
    accessibility: [
      'Each entry is an article labelled by its role line.',
      'The attachment list has its own label.',
      'The expand toggle is a button with aria-expanded and aria-controls.',
      'The paused badge is visible text, not colour alone; its paused state adds no native title.',
      'The … marker is aria-hidden; the expand button remains the accessible way to read the full message.',
    ],
    usedIn: [
      { label: 'Transcript', href: '#/views/transcript' },
      { label: 'SessionView branch prompt', href: '#/views/session-view' },
    ],
    render: (context) => <TextEntryStory {...context} />,
  },
]
