import { useRef, useState, useEffect, useLayoutEffect } from 'react'
import { buildBranchTurnFooters } from '../../model'
import { Handback } from '../../components/Handback'
import { SESSION_EMPTY } from '../../components/shell/empty-content'
import { StatusBadge } from '../../components/StatusBadge'
import { StatusDot } from '../../components/ui/StatusDot'
import { statusTone, taskWord } from '../../status'
import {
  TaskPrompt,
  TurnFooterView,
  Transcript,
} from '../../components/Transcript'
import { SWEEP_SUMMARY as SB_TASK_SUMMARY } from '../../fixture-kit/shared'
import { SB_TURN_FOOTERS, SB_LIVE_MODEL, SB_TASK, SB_BRANCH_ENTRIES, SB_MODEL } from '../../fixture-kit/specimens/audit-models'
import { SB_TASK_TOOL_ID } from '../../fixture-kit/specimens/audit-session'
import { SB_LIVE_EVENTS } from '../../fixture-kit/specimens/audit-queue'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'
import { TASK_STATUSES } from './shared'

function StatusStory() {
  return (
    <div className="sb-status-story">
      <div className="sb-status-grid">
        {TASK_STATUSES.map((status) => (
          <div className="sb-status-cell" key={status}>
            <StatusBadge status={status} />
            <span className="sb-cell-label">StatusBadge · {status}</span>
          </div>
        ))}
      </div>
      <div className="sb-status-grid">
        {TASK_STATUSES.map((status) => {
          const word = taskWord(status)
          return (
            <div className="sb-status-cell" key={`dot-${status}`}>
              <span className="sb-dot-pair">
                <StatusDot word={word} />
                <span className="crew-status-text" data-tone={statusTone(word)}>
                  {word}
                </span>
              </span>
              <span className="sb-cell-label">StatusDot · {word}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function HandbackStory({ variant }: StoryContext) {
  return (
    <div className="sb-panel sb-handback-panel">
      <Handback
        text={variant === 'short' ? 'No unreachable branch was found.' : SB_TASK_SUMMARY}
        label={variant === 'background' ? 'background report' : 'hand-back'}
      />
      <p className="sb-note">
        The header is the whole disclosure and starts collapsed. Expanding shows
        the full report in place; collapsing anchors the report top below any
        sticky ancestor headers, never the page.
      </p>
    </div>
  )
}

function TurnFooterStory({ variant }: StoryContext) {
  const footer = SB_TURN_FOOTERS[SB_TURN_FOOTERS.length - 1]
  const holderRef = useRef<HTMLDivElement | null>(null)
  const [revealed, setRevealed] = useState(true)
  useEffect(() => {
    setRevealed(true)
  }, [variant])
  useLayoutEffect(() => {
    const element = holderRef.current?.querySelector<HTMLElement>('.turn-footer')
    element?.setAttribute('data-revealed', revealed ? 'true' : 'false')
  }, [revealed, footer.key])
  return (
    <div className="sb-turn-footer-story">
      <div
        className="sb-turn-footer-slot"
        ref={holderRef}
        tabIndex={0}
        onPointerEnter={() => setRevealed(true)}
        onPointerLeave={() => setRevealed(false)}
        onFocus={() => setRevealed(true)}
        onBlur={() => setRevealed(false)}
      >
        <div className="sb-turn-footer-prompt">
          <span className="text-role">assistant</span>
          <span className="sb-turn-footer-copy">
            The dry run completed with nothing published.
          </span>
        </div>
        <TurnFooterView footer={footer} />
      </div>
      <p className="sb-note">
        Hover or focus the specimen. The turn footer’s 22.5px slot is always
        reserved, so revealing the metadata never moves the next block. In
        production the Transcript drives the reveal attribute.
      </p>
    </div>
  )
}

function TranscriptStory({ variant }: StoryContext) {
  const ref = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    if (!ref.current) return
    ref.current.scrollTop =
      variant === 'collapsed' ? 0 : ref.current.scrollHeight
  }, [variant])
  // The collapsed variant renders the full default fixture, then closes the
  // first half-turn through its real header so the collapsed state is visible
  // without a second render tree.
  useEffect(() => {
    if (variant !== 'collapsed') return
    const frame = ref.current
    if (!frame) return
    let second = 0
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const head = frame.querySelector<HTMLElement>('.assistant-turn-head')
        if (head?.getAttribute('aria-expanded') === 'true') head.click()
      })
    })
    return () => {
      cancelAnimationFrame(first)
      if (second) cancelAnimationFrame(second)
    }
  }, [variant])
  if (variant === 'empty') {
    return (
      <div className="sb-transcript-frame">
        <Transcript
          model={SB_LIVE_MODEL}
          entries={[]}
          empty={SESSION_EMPTY}
          onFocus={() => {}}
        />
      </div>
    )
  }
  if (variant === 'branch') {
    const prompt =
      SB_TASK?.prompt ??
      'Read src/export/index.ts and follow its imports. Report every unreachable branch.'
    const branchFooters = buildBranchTurnFooters(SB_BRANCH_ENTRIES, SB_LIVE_EVENTS, {
      model: SB_TASK?.model ?? null,
      effort: SB_TASK?.effort ?? null,
    })
    return (
      <div className="sb-transcript-frame">
        <Transcript
          model={SB_MODEL}
          entries={SB_BRANCH_ENTRIES}
          footers={branchFooters}
          leading={
            <>
              <TaskPrompt text={prompt} toolUseId={SB_TASK_TOOL_ID} />
              <Handback text={SB_TASK_SUMMARY} />
            </>
          }
          onFocus={() => {}}
        />
      </div>
    )
  }
  return (
    <div className="sb-transcript-frame" ref={ref}>
      <Transcript
        model={SB_LIVE_MODEL}
        footers={SB_TURN_FOOTERS}
        onFocus={() => {}}
      />
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'status-badge',
    order: 140,
    level: 'controls',
    title: 'StatusBadge',
    blurb:
      'All five task states as text badges, plus the StatusDot and word pairing the crew rail uses.',
    source: 'app/src/components/StatusBadge.tsx',
    layout: 'pad',
    previewHeight: 180,
    canvasHeight: 340,
    notes: [
      'The words come from the status vocabulary: queued, running, done, failed, launched. Shown uppercase.',
      'The badge is the shared StatusPill at the size of the transcript’s kickers.',
      'Launched is its own state: the agent was started in the background and has not reported.',
      'The dot is the shared ui/StatusDot; the crew rail and the header menu use the same one.',
    ],
    behavior: ['Static display; the running dot pulses, the launched dot has a ring.'],
    accessibility: [
      'The badge is text, so colour is not the only signal.',
      'The dot is aria-hidden and always paired with a word.',
    ],
    usedIn: [
      { label: 'TaskCard', href: '#/composites/task-card' },
      { label: 'CrewRail', href: '#/composites/crew-rail' },
    ],
    render: () => <StatusStory />,
  },
  {
    id: 'handback',
    order: 230,
    level: 'controls',
    title: 'Handback',
    blurb:
      'The subagent report block: header-only while collapsed, fully expanded in place, with no inner scroller.',
    source: 'app/src/components/Handback.tsx',
    variants: [
      { id: 'long', label: 'hand-back' },
      { id: 'background', label: 'background report' },
      { id: 'short', label: 'one line' },
    ],
    layout: 'pad',
    previewHeight: 220,
    canvasHeight: 460,
    notes: [
      'The head shows the label and exact line count.',
      'The label is “hand-back”, or “background report” for an agent that ran in the background.',
      'The whole header is the disclosure; the body is mounted on the first open and hidden after that.',
      'Markdown is rendered by the shared Markdown component.',
    ],
    behavior: ['Expand removes the cap; collapsing anchors the report top.'],
    accessibility: ['The disclosure is a native button with its text as the label.'],
    usedIn: [
      { label: 'TaskCard', href: '#/composites/task-card' },
      { label: 'SessionView branch', href: '#/views/session-view' },
    ],
    render: (context) => <HandbackStory {...context} />,
  },
  {
    id: 'turn-footer',
    order: 360,
    level: 'composites',
    title: 'Turn footer',
    blurb:
      'The per-turn metadata line, exported from Transcript and revealed on hover or focus without moving the next block.',
    source: 'app/src/components/transcript/TurnFooterView.tsx',
    layout: 'pad',
    previewHeight: 160,
    canvasHeight: 340,
    notes: [
      'Provider, model and effort on the left; duration, clock and cost on the right.',
      'Missing metrics stay em-dashes.',
      'The same component is emitted after each assistant run: root, subagent pane and the branch transcript inside a task card.',
      'Duration uses the shared format: `1.5s`, `1m 05s`.',
    ],
    behavior: ['Hover or focus the slot to reveal; move away to conceal.'],
    accessibility: [
      'The turn footer is not focusable by itself; it reveals from the turn’s focusable children.',
      'Time uses a <time> element with a full tooltip.',
    ],
    usedIn: [
      { label: 'Transcript', href: '#/views/transcript' },
      { label: 'SessionView', href: '#/views/session-view' },
    ],
    render: (context) => <TurnFooterStory {...context} />,
  },
  {
    id: 'transcript',
    order: 380,
    level: 'views',
    title: 'Transcript',
    blurb:
      'The shared renderer for every session and branch: one clickable ASSISTANT header per half-turn, text, collapsed tool groups with pretty MCP names and assistant thoughts, tasks, attachments, hand-backs and turn footers. Each half-turn starts expanded and collapses as one body.',
    source: 'app/src/components/Transcript.tsx',
    variants: [
      { id: 'full', label: 'full session' },
      { id: 'collapsed', label: 'collapsed half-turn' },
      { id: 'branch', label: 'branch' },
      { id: 'empty', label: 'empty' },
    ],
    layout: 'transcript',
    previewHeight: 340,
    canvasHeight: 720,
    notes: [
      'One renderer for root and branch views, per the project rules.',
      'Each assistant half-turn gets exactly one ASSISTANT header row above its first artifact, whatever that artifact is: text, thinking, tool group or task card. The header is the label; assistant text and standalone rows never repeat it, and nothing is sticky.',
      'The header is the whole row and a native button: the ASSISTANT label, the rule line and the chevron all toggle the half-turn. It starts expanded; clicking it again expands. A new half-turn starts expanded.',
      'Collapsing hides every assistant artifact in that half-turn (text, thoughts, tools, task cards, tool groups, the turn footer and any seam) until the next user prompt. The body is hidden, not unmounted: text clamp state, tool-group open state and expanded tool results survive collapse and re-expand, and there is only one header and one body tree.',
      'Later assistant text in the same turn does not repeat the header. A compaction seam after assistant content stays inside the same half-turn, so it cannot split the turn or add a second header.',
      'Consecutive tool calls form a group that starts collapsed, or open when the reader had opened its row before the next call arrived (story: Tool group, forming). The head prints the total calls in .tool-group-total, the pretty types (MCP `server:tool`, UUID shortened to `f0e1d2c3-…:batch`) with a muted per-item `.tool-group-count`, the thought count and any failed/denied pills.',
      'A thought in that run is a ThinkingBlock step in the original call order; opening the group reveals it between the tool rows and the minimap draws a muted-rose thinking band for it. The thinking-block and transcript stories cover the long body, short body, sticky stack and empty/redacted filtering.',
      'The group mounts one row per entry (ToolRow for calls, ThinkingBlock for thoughts) and one body: collapsed shows pinned failed/denied rows under a pinned header, expanded shows every row in its original order. An expanded tool result survives collapse and re-open; there is no second pinned container.',
      'The branch view passes its prompt and hand-back through the leading slot.',
      'Timestamps come from the real turn-footer builder.',
    ],
    behavior: [
      'Click anywhere on an ASSISTANT header to collapse that half-turn; click again to expand it. Other half-turns and user prompts are unaffected.',
      'The collapsed body is hidden, not unmounted. Expand a tool group and a tool result, collapse the half-turn, then expand it: the group and result are still open and the same nodes return.',
      'The collapsed header keeps the turn stamp, so hovering it still resolves the half-turn footer logic; the footer itself is hidden with the body.',
      'Scroll the transcript; the turn footer reveals inside the hovered turn while its half-turn is expanded.',
      'Expand a tool group to show its calls and thoughts; failed and denied rows remain visible while collapsed. Collapse and re-open to confirm an expanded result stays open.',
      'Compare the head’s pretty `server:tool` summary with the raw `mcp__…` name printed in each ToolRow; the tooltip and aria label use the same pretty text.',
      'Hovering or focusing a block keeps the footer visible through its bottom margin. Inside a card’s branch transcript the branch turn and the turn that holds the card both show theirs.',
      'Thinking headers are independent disclosures; opening one expands only that thought and the group head stays above it.',
    ],
    accessibility: [
      'The scroller is a <main> labelled “Session transcript” in SessionView.',
      'Each ASSISTANT header is a native button with aria-expanded, aria-controls and an Expand/Collapse assistant turn name; the chevron is decorative and the header paints no native title.',
      'The tool-group toggle is a button with aria-expanded; the single collapsed body is labelled “Pinned failures” only when pinned rows are shown.',
      'Turn footers are decorative metadata; user and assistant articles carry the content. Collapsing a half-turn removes its body from the accessibility tree with the hidden attribute.',
    ],
    usedIn: [{ label: 'SessionView', href: '#/views/session-view' }],
    render: (context) => <TranscriptStory {...context} />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'CompactionSeam.tsx',
    order: 50,
    status: 'story',
    story: 'compaction',
    note: 'Durable seam in requested/working/done/failed, automatic done-only and missing-metadata states; the transcript variant renders the real `system/compact_boundary` entry and the minimap fold line from real `postTokens`. The fold is only the 1px orange line; its focusable hit opens the shared tooltip with summary/post tokens, trigger, pre in → post out and duration.',
  },
  {
    file: 'Handback.tsx',
    order: 200,
    status: 'story',
    story: 'handback',
    note: 'Header-only report with full in-place expansion.',
  },
  {
    file: 'Markdown.tsx',
    order: 230,
    status: 'parent',
    note: 'Covered by Transcript text blocks, Handback, TaskCard summaries and the type foundation specimen.',
  },
  {
    file: 'StatusBadge.tsx',
    order: 360,
    status: 'story',
    story: 'status-badge',
    note: 'All five task statuses and the StatusDot pairing.',
  },
  {
    file: 'ThinkingBlock.tsx',
    order: 370,
    status: 'story',
    story: 'thinking-block',
    note: 'Collapsed, expanded long/short at full content height, grouped, mixed pills (2 thoughts / 1 thought + failed/denied), sticky stack and release, and empty/redacted filtering through the real buildModel path. The group mounts one row per entry (ToolRow or ThinkingBlock) and one body: collapsed shows pinned failed/denied rows under a pinned header, expanded shows all rows in order, and an expanded tool result survives collapse/re-open. An open group contributes one muted-rose thinking band per thought to the minimap in DOM order; a collapsed group contributes none. The thought body has no cap, inner scrollbar, hint, clipped-state measurement or focusable scroll region; no streaming state and no native titles.',
  },
  {
    file: 'Transcript.tsx',
    order: 390,
    status: 'story',
    story: 'transcript',
    note: 'Full, collapsed-half-turn, branch and empty variants, plus the tool-group-header MCP specimen. Each assistant half-turn gets one real ASSISTANT header button above its first artifact; the whole row toggles and every group defaults to expanded. Later assistant text does not repeat the label and nothing is sticky. Collapsing hides the half-turn body with the hidden attribute (not unmounted), so text clamp state, tool-group open state and expanded tool results survive; a seam after assistant content stays in the same half-turn and the collapsed header still opens a minimap block. Tool groups start collapsed, or open around a row the reader had opened before the group formed, and mount one row per entry (ToolRow for calls, ThinkingBlock for thoughts) and one body: collapsed shows pinned failed/denied rows with a pinned header, expanded shows all rows in order, and an expanded tool result survives collapse/re-open. The group head prints the call total in .tool-group-total and per-tool ×n in .tool-group-count; MCP names render pretty (server:tool, UUID shortened to f0e1d2c3-…) while the raw mcp__… name stays in ToolRow and data. Running ToolRows reserve a 12px spinner slot and expose aria-busy. ToolRow, TaskCard and TurnFooterView are exported and covered by composites. The TaskCard prompt and branch transcript toggles share the task-toggle sticky contract; in a transcript scroller the open prompt sticks directly below the task head, the branch toggle stacks below it, and a closed prompt contributes no stacking offset. ThinkingEntry rows render the real ThinkingBlock; consecutive thoughts and calls form a group, with the group head pinned above the thinking header. Open groups feed their thinking bands to the minimap in DOM order. Optimistic queued prompts show queued, paused, sending or send-failed in the user gutter; only a paused queue row adds the dashed PAUSED badge without a native title. A `system/compact_boundary` renders the real CompactionSeam entry; the optional `trailing` slot holds the optimistic requested/working/failed seam while a boundary is pending. Bash user prompts (first non-space !) render the variant 02 kicker, ❯ rail and raw command inside the shared user row; the bash-user-message story covers short, long and normal prompts. Clamped user rows carry a decorative aria-hidden … at the measured cut without changing the box or gutter.',
  },
]
