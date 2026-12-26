import { useRef, useState, useEffect } from 'react'
import type { TextEntry, ReplayModel, ToolEntry } from '../../model'
import { Transcript, ToolRow, TaskCard } from '../../components/Transcript'
import { SB_BASH_SHORT_ENTRY, SB_BASH_LONG_ENTRY, SB_BASH_NORMAL_ENTRY } from '../../fixture-kit/specimens/prompts'
import { SB_LIVE_MODEL, SB_RUNNING_MODEL, SB_MODEL } from '../../fixture-kit/specimens/audit-models'
import { SB_TOOL_RUNNING, SB_TOOL_ERROR, SB_TOOL_LONG, SB_TOOL_IMAGES, SB_TOOL_SUCCESS, SB_MCP_GROUP_MODEL, SB_MCP_BATCH_NAME, SB_MCP_DOCS_NAME } from '../../fixture-kit/specimens/tool-rows'
import { SB_TASK_TOOL_ID } from '../../fixture-kit/specimens/audit-session'
import type { Ordered, Story, StoryContext } from './types'
import { afterFrames } from './shared'

function BashUserMessageStory() {
  const entries: TextEntry[] = [
    SB_BASH_SHORT_ENTRY,
    SB_BASH_LONG_ENTRY,
    SB_BASH_NORMAL_ENTRY,
  ]
  return (
    <div className="sb-transcript-frame sb-bash-story">
      <Transcript
        model={SB_LIVE_MODEL}
        entries={entries}
        onFocus={() => {}}
      />
    </div>
  )
}

function ToolRowStory({ variant }: StoryContext) {
  const source =
    variant === 'running'
      ? SB_TOOL_RUNNING
      : variant === 'error'
        ? SB_TOOL_ERROR
        : variant === 'long'
          ? SB_TOOL_LONG
          : variant === 'images'
            ? SB_TOOL_IMAGES
            : SB_TOOL_SUCCESS
  return (
    <div className="sb-panel sb-tool-panel">
      <ToolRow entry={source.entry} model={source.model} />
      <p className="sb-note">
        Blocks start collapsed and show the header only. A running tool shows a
        10px spinner inside a fixed 12px status slot before the chevron, so the
        header keeps its height when the result replaces it. Under reduced motion
        the spinner stops but stays visible. Expanding removes the result cap and
        grows the row to its full height in the transcript scroller; an image
        result keeps the same row and preview strip.
      </p>
    </div>
  )
}

function ToolGroupStory({ variant }: StoryContext) {
  const frameRef = useRef<HTMLDivElement | null>(null)
  const measureRef = useRef<() => void>(() => {})
  const [readout, setReadout] = useState({
    total: '—',
    types: '—',
    aria: '—',
    raw: '—',
  })

  useEffect(() => {
    const measure = () => {
      const frame = frameRef.current
      const head = frame?.querySelector<HTMLElement>('.tool-group-head')
      setReadout({
        total:
          frame?.querySelector<HTMLElement>('.tool-group-total')?.textContent ??
          '—',
        types:
          frame
            ?.querySelector<HTMLElement>('.tool-group-types')
            ?.textContent?.replace(/\s+/g, ' ')
            .trim() ?? '—',
        aria: head?.getAttribute('aria-label') ?? '—',
        raw:
          frame
            ?.querySelector<HTMLElement>('.tool-row .tool-name')
            ?.textContent?.trim() ?? '—',
      })
    }
    measureRef.current = measure
    const dispose = afterFrames(3, () => {
      if (variant === 'expanded') {
        frameRef.current
          ?.querySelector<HTMLButtonElement>(
            '.tool-group-head[aria-expanded="false"]',
          )
          ?.click()
      }
      afterFrames(3, measure)
    })
    return dispose
  }, [variant])

  return (
    <div className="sb-tool-group-story">
      <div
        className="sb-tool-group-frame"
        ref={frameRef}
        onClick={() => afterFrames(2, () => measureRef.current())}
      >
        <Transcript model={SB_MCP_GROUP_MODEL} onFocus={() => {}} />
      </div>
      <div className="sb-inline-tools">
        <span className="sb-cell-label">total</span>
        <span className="sb-readout">{readout.total}</span>
        <span className="sb-cell-label">summary</span>
        <span className="sb-readout">{readout.types}</span>
      </div>
      <div className="sb-inline-tools">
        <span className="sb-cell-label">head aria-label</span>
        <span className="sb-readout">{readout.aria}</span>
      </div>
      <div className="sb-inline-tools">
        <span className="sb-cell-label">raw ToolRow name</span>
        <span className="sb-readout">{readout.raw}</span>
      </div>
      <p className="sb-note">
        The real Transcript groups the three consecutive MCP calls. The head
        prints the total in <code>.tool-group-total</code> and each pretty
        `server:tool` with its muted per-item <code>.tool-group-count</code>
        (`×2`, `×1`). A UUID server shortens to `f0e1d2c3-…` for display; the
        raw names (<code>{SB_MCP_BATCH_NAME}</code>,{' '}
        <code>{SB_MCP_DOCS_NAME}</code>) stay on every ToolRow and in the data.
        The head tooltip and aria label use the pretty summary.
      </p>
    </div>
  )
}

function TaskStory({ variant }: StoryContext) {
  const source: ReplayModel = variant === 'running' ? SB_RUNNING_MODEL : SB_MODEL
  const entry = source.entries.find(
    (item): item is ToolEntry =>
      item.kind === 'task' && item.toolUseId === SB_TASK_TOOL_ID,
  )
  const task = source.tasksByToolUseId[SB_TASK_TOOL_ID]
  const [focused, setFocused] = useState('')
  const frameRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (variant !== 'prompt') return
    const toggle = frameRef.current?.querySelector<HTMLElement>('.task-prompt-toggle')
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click()
  }, [variant])
  if (!entry || !task) return <div className="sb-note">Fixture task is unavailable.</div>
  return (
    <div className="sb-task-story" ref={frameRef}>
      <TaskCard
        entry={entry}
        task={task}
        model={source}
        onFocus={setFocused}
        initialExpandedTaskUseId={variant === 'branch' ? SB_TASK_TOOL_ID : undefined}
      />
      <p className="sb-note">
        Kicker stats are middot-separated across the top. The running variant
        puts the inline task_progress description next to the title. “Show task
        prompt” precedes “Show branch transcript”; the hand-back is last, with its
        line count right-aligned in the header.
      </p>
      <div className="sb-inline-tools">
        <span className="sb-cell-label">focus target</span>
        <span className="sb-readout">{focused || '—'}</span>
        <span className="sb-note">
          Open and “show branch transcript” are live; focus is recorded locally.
        </span>
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'bash-user-message',
    order: 290,
    level: 'composites',
    title: 'Bash user message',
    blurb:
      'Variant 02 of the bash prompt: a sent prompt that starts with ! renders a quiet bash · shell command kicker over a 13px ❯ rail and the runnable command, inside the unchanged production user row.',
    source: 'app/src/components/transcript/UserMessage.tsx',
    variants: [{ id: 'rows', label: 'short · long · normal' }],
    layout: 'transcript',
    previewHeight: 260,
    canvasHeight: 480,
    notes: [
      'Detection is the first non-space character: a sent prompt that begins with !. The bang and the whitespace after it are removed from the rendered command; backslashes, pipes, quotes, $, globs and newlines stay verbatim.',
      'The kicker is real text: amber bash, a muted middot separator marked aria-hidden, then shell command. The ❯ rail is 13px wide and aria-hidden; the command is a <code> element in a 13px minmax(0,1fr) grid with a 6px gap.',
      'There is no border, fill, copy control or terminal block. The existing production right rule, USER label gutter and content column are untouched.',
      'A long command wraps inside the content column, and the glyph rail and label gutter stay put at 480. The long variant is a single 49-character command.',
      'The normal row is the contrast specimen. A bare !, whitespace + !, /compact, $ command and any text with ! later in the prompt stay normal user messages.',
      'Attachments, when present, stay below the command in the existing strip; the queue badge and collapse toggle keep their gutter positions.',
    ],
    behavior: [
      'All three rows are the real Transcript renderer; nothing is interactive and no command runs or copies.',
      'A command longer than the four-line toggle threshold keeps the existing three-line clamp with EXPAND / COLLAPSE in the gutter.',
    ],
    accessibility: [
      'The marker and separator are aria-hidden; the kicker reads as bash shell command before the command text.',
      'The command is a code element, so the browser exposes it as code rather than prose or a button.',
      'The existing user article, role label and attachment list keep their production labels.',
    ],
    usedIn: [
      { label: 'Transcript', href: '#/views/transcript' },
      { label: 'SessionView', href: '#/views/session-view' },
    ],
    render: () => <BashUserMessageStory />,
  },
  {
    id: 'tool-row',
    order: 300,
    level: 'composites',
    title: 'ToolRow',
    blurb:
      'A tool call and its result: success, running with a live spinner, error, a long result and an image result. Truncated command summaries reveal a full COMMAND section before RESULT.',
    source: 'app/src/components/transcript/ToolRow.tsx',
    variants: [
      { id: 'success', label: 'success' },
      { id: 'running', label: 'running' },
      { id: 'error', label: 'error' },
      { id: 'long', label: 'long result' },
      { id: 'images', label: 'image result' },
    ],
    layout: 'pad',
    previewHeight: 220,
    canvasHeight: 440,
    notes: [
      'The header summary is produced by the shared formatToolInput helper.',
      'Every row starts collapsed; the header is the disclosure.',
      'A running row shows a 10px animated spinner in a fixed 12px slot in the right status position before the chevron. The slot reserves the same width as the ok/error label, so the header never changes height when the result lands.',
      'Under prefers-reduced-motion the spinner stops animating but remains visible at the same size.',
      'When a command summary is truncated, the open body shows the full COMMAND section before RESULT.',
      'Open results have no height cap and no inner scroll.',
      'A running row opens too: it shows the whole command when the head cuts it, and a result section that says “running”.',
    ],
    behavior: [
      'Expand/collapse a result in place; the header sticks while open.',
      'Switch to running to see the spinner animate; the slot replaces cleanly with ok or error in the other variants.',
    ],
    accessibility: [
      'The expand control is a button with aria-expanded.',
      'While the result is pending the row and its header expose aria-busy=true, and the spinner is a role="img" labelled running; the chevron remains aria-hidden.',
    ],
    usedIn: [{ label: 'Transcript', href: '#/views/transcript' }],
    render: (context) => <ToolRowStory {...context} />,
  },
  {
    id: 'tool-group-header',
    order: 310,
    level: 'composites',
    title: 'Tool group header',
    blurb:
      'A collapsed and open MCP tool group: pretty server:tool names, the muted per-item ×n count and the .tool-group-total call total. The head tooltip and aria label use the pretty summary; raw mcp__… names stay in each ToolRow and the data.',
    source: 'app/src/components/transcript/ToolGroup.tsx',
    variants: [
      { id: 'collapsed', label: 'collapsed', hint: 'total + pretty summary · rows mounted but hidden' },
      { id: 'expanded', label: 'expanded', hint: 'every MCP ToolRow in order · raw names visible' },
    ],
    layout: 'pad',
    previewHeight: 260,
    canvasHeight: 520,
    notes: [
      '`mcp__seedbank__list_seeds` renders as `seedbank:list_seeds`. A UUID server shortens to its first eight characters plus an ellipsis: `f0e1d2c3-…:batch`.',
      'The total class is `.tool-group-total` (`3 calls`). `.tool-group-count` is the muted per-item count (`×2`, `×1`), not the group total.',
      'The summary order follows the first appearance of each raw tool name; repeated calls share one pretty entry and increment its count.',
      'The raw name stays the identity: grouping, counts, permissions, `data-mm-tool` and tone classification use the whole `mcp__<server>__<tool>` string. Each ToolRow still prints that raw name.',
      'The group head tooltip and aria label use the same pretty summary. An invalid or non-MCP name renders unchanged with no server prefix.',
      'A lone call has the same frame and body without the head, so the row keeps its instance when the second call makes it a group.',
      'Both states mount one body and one rows tree. Collapsed hides non-pinned rows; expanded shows every row. There is no duplicate pinned container and no native title.',
    ],
    behavior: [
      'Expand or collapse the head; the same ToolRow instances stay mounted and each disclosure keeps its own state.',
      'The readout prints the rendered total, pretty summary, head aria-label and first raw ToolRow name, so display and identity can be compared directly.',
    ],
    accessibility: [
      'The group head is a native button with aria-expanded and aria-controls; its aria-label spells the count, pretty types, thoughts and any failures or denials.',
      'The visual summary is inside the button; the tooltip is supplementary and linked with aria-describedby, never a title.',
      'Pinned failures keep the body labelled “Pinned failures” only while collapsed with pinned rows.',
    ],
    usedIn: [
      { label: 'Transcript', href: '#/views/transcript' },
      { label: 'ThinkingBlock', href: '#/composites/thinking-block' },
    ],
    render: (context) => <ToolGroupStory {...context} />,
  },
  {
    id: 'task-card',
    order: 330,
    level: 'composites',
    title: 'TaskCard',
    blurb:
      'A subagent fork with middot-separated kicker stats, inline task_progress, prompt disclosure, branch transcript and hand-back.',
    source: 'app/src/components/transcript/TaskCard.tsx',
    variants: [
      { id: 'completed', label: 'completed' },
      { id: 'branch', label: 'branch open' },
      { id: 'prompt', label: 'prompt open' },
      { id: 'running', label: 'running' },
    ],
    layout: 'pad',
    previewHeight: 290,
    canvasHeight: 560,
    notes: [
      'Kicker items are middot-separated: agent, status, depth, type, id, tokens, calls, elapsed and last tool.',
      'The running kicker carries the inline task_progress description next to the title.',
      'The prompt disclosure sits before the branch transcript toggle and shows the prompt as the user message that the subagent pane shows.',
      'The branch body uses the same EntryList as the root transcript, with turn footers. A child carries no duration, cost or clock, so those print as dashes.',
      'Both toggles use the shared task-toggle sticky contract (data-block-head="task-toggle" and data-sticky-open). In production the prompt sticks directly below the task head, the open branch toggle stacks below it, and a closed prompt contributes no stacking offset.',
      'The hand-back is last and shows its line count right-aligned in the header.',
      'The left edge has the colour of the status; a running card has the blue running tone.',
      'Status is derived from task_notification, task_updated and async launch.',
    ],
    behavior: [
      'Show task prompt expands the prompt before the branch transcript.',
      'Show branch transcript expands the nested entries.',
      'In a transcript scroller, opening the prompt stacks it under the task head and pushes the branch toggle down by exactly the prompt header; closing it returns the branch toggle to the task-head-only offset.',
      'Open records the focus callback locally.',
    ],
    accessibility: [
      'The prompt and branch toggles are buttons with aria-expanded and aria-controls; the prompt toggle adds no separate sticky mechanism.',
      'Open is disabled when no task object exists.',
    ],
    usedIn: [{ label: 'Transcript', href: '#/views/transcript' }],
    render: (context) => <TaskStory {...context} />,
  },
]
