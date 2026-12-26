import { useRef, useState, useLayoutEffect } from 'react'
import { AttachmentStrip, type AttachmentDisplay } from '../../components/AttachmentStrip'
import { QueueHead } from '../../components/composer/QueueHead'
import { Markdown } from '../../components/Markdown'
import { Tooltip } from '../../components/Tooltip'
import { StatusDot, StatusPill } from '../../components/ui/StatusDot'
import { SESSION_WORDS, TASK_WORDS } from '../../status'
import type { Ordered, Story } from './types'

export const FOUNDATION_TOKENS = [
  '--bg',
  '--bg-raised',
  '--panel',
  '--panel-2',
  '--line',
  '--line-strong',
  '--text',
  '--text-2',
  '--muted',
  '--faint',
  '--accent',
  '--run',
  '--done',
  '--fail',
  '--async',
  '--queued',
]

function tokenHex(value: string): string {
  return value.trim().toUpperCase()
}

function TokenStory() {
  const [tokens, setTokens] = useState<{ name: string; value: string }[]>([])
  useLayoutEffect(() => {
    const computed = getComputedStyle(document.documentElement)
    setTokens(
      FOUNDATION_TOKENS.map((name) => ({
        name,
        value: tokenHex(computed.getPropertyValue(name)),
      })),
    )
  }, [])
  return (
    <div className="sb-token-story">
      <div className="sb-token-grid">
        {tokens.map((token) => (
          <div className="sb-token" key={token.name}>
            <span
              className="sb-token-swatch"
              style={{ background: `var(${token.name})` }}
            />
            <span className="sb-token-name">{token.name}</span>
            <span className="sb-token-value">{token.value || '—'}</span>
          </div>
        ))}
      </div>
      <p className="sb-note">
        Surface, line and semantic accents. The swatches read the live custom
        properties from <code>:root</code>; the hex below is the resolved value
        at render time.
      </p>
    </div>
  )
}

const MARKDOWN_SAMPLE =
  'A paragraph with `inline code` and a [link](#/foundations/typography).\n\n- list item\n- second item'

function TypeStory() {
  return (
    <div className="sb-type-story">
      <div className="sb-type-row">
        <span className="sb-type-label">brand · mono 12</span>
        <span className="brand">
          skein<span className="brand-slash">/</span>sessions
        </span>
      </div>
      <div className="sb-type-row">
        <span className="sb-type-label">session title · sans 17</span>
        <span className="session-title">Audit exporter dead branches</span>
      </div>
      <div className="sb-type-row">
        <span className="sb-type-label">settings title · sans 20</span>
        <span className="settings-title">Workspace &amp; session defaults</span>
      </div>
      <div className="sb-type-row">
        <span className="sb-type-label">body · sans 13</span>
        <span className="sb-type-body">
          The scan found three dead paths. No runtime behaviour changed.
        </span>
      </div>
      <div className="sb-type-row">
        <span className="sb-type-label">metadata · mono 9</span>
        <span className="sb-type-meta">
          <span className="session-stat">
            <span className="session-stat-label">turns</span>
            <span className="session-stat-value">3</span>
          </span>
          <span className="turn-footer-sep">·</span>
          <span className="text-role">user</span>
        </span>
      </div>
      <div className="sb-type-row">
        <span className="sb-type-label">production floor · mono 9</span>
        <span className="settings-note sb-type-floor">
          local only · no audio leaves this machine
        </span>
      </div>
      <div className="sb-type-row">
        <span className="sb-type-label">markdown</span>
        <Markdown className="sb-type-markdown" text={MARKDOWN_SAMPLE} />
      </div>
    </div>
  )
}

const LABEL_ATTACHMENTS: AttachmentDisplay[] = [
  { id: 'sbx-label-image', kind: 'image', mime: 'image/png', name: 'export-map.png', size: 3_570 },
  {
    id: 'sbx-label-doc',
    kind: 'document',
    mime: 'text/markdown',
    name: 'review-notes.md',
    size: 3_842,
    status: 'uploading',
  },
]

const UPLOADING = LABEL_ATTACHMENTS.slice(1)

function LabelsStory() {
  return (
    <div className="sb-label-story">
      <div className="sb-label-row">
        <span className="sb-type-label">tags</span>
        <span className="tag">depth 1</span>
        <span className="tag tag-async">async</span>
        <StatusPill word="not started" />
        <StatusPill word="active" />
        <StatusPill word="working" />
      </div>
      <div className="sb-label-row">
        <span className="sb-type-label">result + queue</span>
        <span className="result-state">ok</span>
        <span className="result-state is-error">error</span>
        <Tooltip content="Permission denied by rule">
          <span className="deny-badge">denied</span>
        </Tooltip>
        <span className="queue-badge is-queued">queued</span>
        <span className="queue-badge is-sending">sending</span>
        <span className="queue-badge is-failed">send failed</span>
      </div>
      <div className="sb-label-row">
        <span className="sb-type-label">queue row state</span>
        {(['queued', 'sending', 'paused', 'failed'] as const).map((word) => (
          <span className={`composer-queue-state is-${word}`} key={word}>
            {word}
          </span>
        ))}
      </div>
      <div className="sb-label-row">
        <span className="sb-type-label">attachment</span>
        <AttachmentStrip attachments={LABEL_ATTACHMENTS} label="Attachment specimens" />
      </div>
    </div>
  )
}

function DotsStory() {
  return (
    <div className="sb-dot-story">
      <div className="sb-dot-grid">
        {TASK_WORDS.map((word) => (
          <div className="sb-dot-cell" key={word}>
            <StatusDot word={word} />
            <span className="sb-dot-label">task · {word}</span>
          </div>
        ))}
      </div>
      <div className="sb-dot-grid">
        {SESSION_WORDS.map((word) => (
          <div className="sb-dot-cell" key={word}>
            <StatusDot word={word} />
            <span className="sb-dot-label">session · {word}</span>
          </div>
        ))}
        <div className="sb-dot-cell">
          <span className="connection-dot" />
          <span className="sb-dot-label">connection</span>
        </div>
        <div className="sb-dot-cell">
          <AttachmentStrip attachments={UPLOADING} label="Upload in progress" />
          <span className="sb-dot-label">upload spinner</span>
        </div>
      </div>
    </div>
  )
}

function RulesStory() {
  const [queueOpen, setQueueOpen] = useState(true)
  const queueToggle = useRef<HTMLButtonElement>(null)
  return (
    <div className="sb-rule-story">
      <div className="sb-rule-block">
        <span className="sb-type-label">text role rule</span>
        <div className="text-role-line">
          <span className="text-role">assistant</span>
          <span className="text-rule" />
        </div>
        <div className="text-role-line">
          <span className="text-role">user</span>
          <span className="text-rule" />
        </div>
      </div>
      <div className="sb-rule-block">
        <span className="sb-type-label">queue head</span>
        <div className="composer-queue">
          <QueueHead
            counts={{ total: 2, runnable: 2, paused: 0 }}
            open={queueOpen}
            onToggle={() => setQueueOpen((value) => !value)}
            toggleRef={queueToggle}
            listId="sb-rules-queue-list"
          />
          <div id="sb-rules-queue-list" hidden={!queueOpen} />
        </div>
      </div>
      <div className="sb-rule-block">
        <span className="sb-type-label">separators</span>
        <div className="sb-rule-line">
          <span>claude-opus-4-6</span>
          <span className="turn-footer-sep">·</span>
          <span className="sb-muted">inline metadata separators</span>
        </div>
      </div>
      <div className="sb-rule-block">
        <span className="sb-type-label">reserved turn-footer slot</span>
        <div className="sb-rule-slot">
          <span>
            The 22.5px metadata slot is reserved even while the turn footer is
            hidden.
          </span>
          <span className="sb-rule-slot-line" aria-hidden="true" />
        </div>
      </div>
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'tokens',
    order: 10,
    level: 'foundations',
    title: 'Colour tokens',
    blurb:
      'The sixteen surface, line and semantic tokens that every component reads from :root. Resolved values are printed at runtime.',
    source: 'app/src/styles/base.css',
    layout: 'pad',
    previewHeight: 200,
    canvasHeight: 420,
    notes: [
      'Live custom properties, not a copied palette.',
      'Accent is reserved for focus, selection and the brand slash.',
      'Semantic run/done/fail/async/queued are never reassigned by the storybook.',
    ],
    behavior: ['Swatches read the computed value on mount.', 'Hovering a swatch has no effect.'],
    accessibility: ['Every swatch is a labelled text block; colour is never the only label.'],
    usedIn: [
      { label: 'Foundation strip on the landing page', href: '#/' },
      { label: 'Every component' },
    ],
    render: () => <TokenStory />,
  },
  {
    id: 'typography',
    order: 20,
    level: 'foundations',
    title: 'Type',
    blurb:
      'Brand, display, body, metadata and markdown in the app’s real type styles, from the components that print them. Sans for reading, mono for identifiers.',
    source: 'app/src/styles/text.css',
    layout: 'pad',
    previewHeight: 220,
    canvasHeight: 520,
    notes: [
      'Inter with a system fallback; Berkeley Mono with Iosevka and Cascadia fallbacks.',
      'Metadata is mono, tabular and narrow; titles stay sans.',
      'Production’s minimum rendered text size is 9px. The sample includes an explicit 9px floor row; the storybook’s own 8px row labels are chrome and do not ship.',
      'Markdown inherits the transcript’s line length, not a separate prose theme.',
      'The metadata row is a header stat (session-stat classes) and the markdown row is the Markdown component; the other rows carry the production classes.',
    ],
    behavior: ['Resize the canvas to see the title ellipsis and wrapping.'],
    accessibility: [
      'Body text is 13px with a 1.55 line height in the surrounding styles.',
      'Production text does not render below 9px; metadata and notes sit at that floor. The 8px labels above the rows belong to the storybook chrome, not the app surface.',
    ],
    usedIn: [{ label: 'Transcript', href: '#/views/transcript' }],
    render: () => <TypeStory />,
  },
  {
    id: 'labels',
    order: 40,
    level: 'foundations',
    title: 'Labels & tags',
    blurb:
      'Status pills, depth and async tags, transcript queue badges, queue row states, result states, deny markers and attachment chips — the small vocabulary that carries state.',
    source: 'app/src/components/ui/StatusDot.tsx',
    layout: 'pad',
    previewHeight: 190,
    canvasHeight: 400,
    notes: [
      'Tags are mono, uppercase and tightly tracked.',
      'Queue badges distinguish queued, sending and failed; failed is the only red one.',
      'Denied is amber, not red: it is a decision, not a crash.',
      'The pills are the shared StatusPill; the queue row states are the composer queue’s own; the attachment chips are the real AttachmentStrip, one of them uploading.',
    ],
    behavior: ['No labels are interactive; they are state, not controls.'],
    accessibility: [
      'Queue state is text, not colour alone.',
      'Denied carries the decision reason in a shared tooltip in production.',
    ],
    usedIn: [
      { label: 'TaskCard', href: '#/composites/task-card' },
      { label: 'Queue panel', href: '#/controls/queue-panel' },
      { label: 'AttachmentStrip', href: '#/controls/attachment-strip' },
    ],
    render: () => <LabelsStory />,
  },
  {
    id: 'status-dots',
    order: 70,
    level: 'foundations',
    title: 'Status dots',
    blurb:
      'Every task and session word as the shared status dot, plus the connection dot and the upload spinner. The dot is paired with a word everywhere it carries meaning.',
    source: 'app/src/components/ui/StatusDot.tsx',
    layout: 'pad',
    previewHeight: 190,
    canvasHeight: 420,
    notes: [
      'Pulse is reserved for active work; it never changes the dot’s size.',
      'Task and session words are separate vocabularies; both draw with the one ui/StatusDot.',
      'The upload spinner is a dot with an animated ring, shown inside its real attachment chip.',
    ],
    behavior: ['Starting, working, stopping and running dots pulse; everything else is static.'],
    accessibility: [
      'StatusDot is aria-hidden; production always places a status word beside it.',
      'Session dots sit beside their word in the sidebar and the header menu.',
    ],
    usedIn: [
      { label: 'CrewRail', href: '#/composites/crew-rail' },
      { label: 'Status dot and pill', href: '#/controls/status-vocabulary' },
    ],
    render: () => <DotsStory />,
  },
  {
    id: 'rules',
    order: 80,
    level: 'foundations',
    title: 'Rules & separators',
    blurb:
      'The lines that group a transcript block, a queue and a turn footer, from the real QueueHead and the turn-footer separator. The reserved turn-footer slot is included.',
    source: 'app/src/styles/text.css',
    layout: 'pad',
    previewHeight: 190,
    canvasHeight: 420,
    notes: [
      'The text role rule runs from the role label to the right edge of the block.',
      'Metadata separators are dots, not flex gaps.',
      'The turn footer reserves its height even while hidden.',
    ],
    behavior: ['The turn footer reveals only inside a Transcript in production.'],
    accessibility: ['Separators are decorative text; screen readers read the surrounding values.'],
    usedIn: [
      { label: 'Transcript', href: '#/views/transcript' },
      { label: 'Turn footer', href: '#/composites/turn-footer' },
    ],
    render: () => <RulesStory />,
  },
]
