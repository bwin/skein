import { useMemo, type CSSProperties, type ReactNode } from 'react'
import { CompactionSeam } from '../../components/CompactionSeam'
import { AssistantHalfTurn } from '../../components/transcript/AssistantHalfTurn'
import { ToolRow } from '../../components/transcript/ToolRow'
import { DisclosureHead } from '../../components/ui/DisclosureHead'
import { eventBuilders, toolUse } from '../../fixture-kit/events'
import { buildModel, type CompactionMetadata, type ToolEntry } from '../../model'
import { useAnchoredDisclosure } from '../../ui/useAnchoredDisclosure'

/** What has arrived so far in the transcript rows of the follow story. */
export interface Rows {
  /** Bodies of 200px in place of 30px. */
  tall: boolean
  /** The running tool has its result. */
  toolDone: boolean
  /** Late previews inside the opened rows have loaded. */
  previews: boolean
  /** Replies inside the assistant turn. */
  replies: number
  /** Messages after the rows. */
  messages: number
  /** The late image of an ordinary message has loaded. */
  messageImage: boolean
}

export const CLOSED: Rows = {
  tall: false,
  toolDone: false,
  previews: false,
  replies: 1,
  messages: 0,
  messageImage: false,
}

const PREVIEW_PX = 40
const row: CSSProperties = { boxSizing: 'border-box', minHeight: 24, padding: '2px 10px' }

const { assistant, toolResult } = eventBuilders('sb-follow')
const TOOL_ID = 'toolu_sb_follow'
const CALL = assistant([toolUse(TOOL_ID, 'Read', { file_path: 'src/follow.ts' })])
const RESULT = toolResult(TOOL_ID, 'export const follow = true')
const SEAM: CompactionMetadata = {
  trigger: 'manual',
  preTokens: 120_000,
  postTokens: 18_000,
  cumulativeDroppedTokens: null,
  durationMs: 4_000,
  precomputed: null,
}

/** An image that takes its height when it has loaded, without a DOM change. */
function Late({ loaded }: { loaded: boolean }) {
  return <div style={{ height: loaded ? PREVIEW_PX : 0, background: 'var(--line)' }} />
}

function Body({ rows, children }: { rows: Rows; children: ReactNode }) {
  return (
    <div className="sb-note" style={{ ...row, minHeight: rows.tall ? 200 : 30 }}>
      {children}
      <Late loaded={rows.previews} />
    </div>
  )
}

/** A story block on the shared hook and head. */
function HookBlock({ rows }: { rows: Rows }) {
  const d = useAnchoredDisclosure<HTMLDivElement>()
  return (
    <div
      className="handback"
      data-block="handback"
      data-block-open={d.open ? 'true' : 'false'}
      ref={d.anchorRef}
    >
      <DisclosureHead
        open={d.open}
        bodyId={d.bodyId}
        onToggle={d.toggle}
        blockHead="handback"
        className="handback-head"
        data-demo="hook head"
      >
        <span className="handback-label">report</span>
        <span className="block-head-spacer" />
      </DisclosureHead>
      {d.mounted ? (
        <div {...d.bodyProps}>
          <Body rows={rows}>the report</Body>
        </div>
      ) : null}
    </div>
  )
}

/** The production tool row: running at first, then with its result. */
function Tool({ done }: { done: boolean }) {
  const model = useMemo(() => buildModel(done ? [CALL, RESULT] : [CALL]), [done])
  const entry = model.entries.find((item): item is ToolEntry => item.kind === 'tool')
  return entry ? <ToolRow entry={entry} model={model} /> : null
}

/** Blocks that the reader opens, then the messages that arrive after them. */
export function FollowRows({ rows }: { rows: Rows }) {
  const body = (rows.tall ? 200 : 30) + (rows.previews ? PREVIEW_PX : 0)
  return (
    <div
      className="sb-follow-rows"
      data-demo="rows"
      // storybook.css sizes the production row bodies from this.
      style={{ '--sb-follow-body': `${body}px` } as CSSProperties}
    >
      {/* The seam is tall; its head is at its foot, just above the other rows. */}
      <CompactionSeam phase="done" metadata={SEAM} />
      <HookBlock rows={rows} />
      <Tool done={rows.toolDone} />
      <AssistantHalfTurn>
        {Array.from({ length: rows.replies }, (_, index) => (
          <article key={index} data-mm-role="assistant" className="sb-note" style={row}>
            reply {index + 1}
          </article>
        ))}
      </AssistantHalfTurn>
      <article data-mm-role="assistant" className="sb-note" style={row}>
        a message with a late image
        <Late loaded={rows.messageImage} />
      </article>
      {Array.from({ length: rows.messages }, (_, index) => (
        <article key={index} data-mm-role="assistant" className="sb-note" style={row}>
          message {index + 1}
        </article>
      ))}
    </div>
  )
}
