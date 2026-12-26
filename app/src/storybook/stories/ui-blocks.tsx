import { AnchoredStory, HeadStory } from './ui-blocks-heads'
import { ChevronStory } from './ui-blocks-chevrons'
import { EmptyStateStory, FieldStory } from './ui-blocks-fields'
import { IconStory } from './ui-blocks-icons'
import type { CoverageRow, Ordered, Story } from './types'

const PAIR_NOTE =
  'A case is a pair when production still has a second form: the production component on the left, the primitive on the right, in two identical boxes. tests/ui-blocks.test.mjs crops both and compares the pixels at 1440, 800 and 480 wide, in every state the pair offers. A case whose production sites all use the primitive shows the primitive alone; the test checks that it opens and closes.'

const base = {
  layout: 'pad' as const,
  previewHeight: 320,
  canvasHeight: 760,
}

export const stories: Ordered<Story>[] = [
  {
    ...base,
    id: 'ui-chevron',
    order: 1200,
    level: 'foundations',
    title: 'Chevron',
    blurb:
      'One chevron mark (down when closed, up when open) on five hosts: block head, thinking head, agent trigger, queue toggle and split caret.',
    source: 'app/src/components/ui/Chevron.tsx',
    notes: [
      PAIR_NOTE,
      'Every chevron is shown in the host classes of its production site; production uses the component everywhere, so no pair has a second side.',
      'The state is the `open` prop (`data-open`), not a parent selector, so the chevron works in any host.',
      'The mark is the same on every host; the variant only keeps the host colour and position.',
    ],
    behavior: ['“open both” flips the chevron of a pair.'],
    accessibility: ['The chevron is decorative (aria-hidden); the host button carries aria-expanded.'],
    usedIn: [
      { label: 'Transcript block heads (block)' },
      { label: 'ThinkingBlock (thinking)' },
      { label: 'HeaderAgentSelect (agent)' },
      { label: 'QueuePanel (queue)' },
      { label: 'SplitButton (split)' },
    ],
    render: () => <ChevronStory />,
  },
  {
    ...base,
    id: 'ui-disclosure-head',
    order: 1210,
    level: 'foundations',
    title: 'DisclosureHead',
    blurb:
      'The head button of a collapsible block: aria-expanded, aria-controls, data-block-head and the chevron, next to the production Handback and ThinkingBlock.',
    source: 'app/src/components/ui/DisclosureHead.tsx',
    notes: [
      PAIR_NOTE,
      'The head keeps its production classes (`handback-head`, `thinking-head`, `task-toggle`): the sticky-header manager reads `data-block-head`, `data-sticky-open` and these classes to pick a layer, and the collapse anchor reads `data-block-head` on the block’s direct children.',
      'A head that is not a sticky block header (the assistant turn) omits `blockHead`, which also drops the `block-head` base class.',
    ],
    behavior: ['Click a head to open and close it; the primitive keeps its body mounted after the first open.'],
    accessibility: ['A real button with aria-expanded and aria-controls pointing at the body id.'],
    usedIn: [
      { label: 'Handback' },
      { label: 'ThinkingBlock' },
      { label: 'Transcript: AssistantHalfTurn, ToolGroup, ToolRow, TaskCard' },
    ],
    render: () => <HeadStory />,
  },
  {
    ...base,
    id: 'ui-anchored-disclosure',
    order: 1220,
    level: 'foundations',
    title: 'useAnchoredDisclosure',
    blurb:
      'The disclosure hook (mount on first open, hide afterwards, keep the collapsed block at its anchor), shown working.',
    source: 'app/src/ui/useAnchoredDisclosure.ts',
    notes: [
      'Body state survives a close: each body holds a click counter and the id it was mounted with.',
      'Collapsing a block you scrolled into returns its top to the top of the scrollport.',
      'The last block is controlled from a button outside it.',
    ],
    behavior: ['Open a block, click its counter, close and reopen: the count stays.'],
    accessibility: ['Each head is a button with aria-expanded and aria-controls.'],
    usedIn: [{ label: 'Transcript blocks (six sites; see the W1.3 report)' }],
    render: () => <AnchoredStory />,
  },
  {
    ...base,
    id: 'ui-icons',
    order: 1230,
    level: 'foundations',
    title: 'Icons',
    blurb:
      'The shared icon module: attach, pause, resume, grip, pencil, close, chevron, send, stop, mic and the rail toggle. The pairs that remain show a copied or older form next to the icon.',
    source: 'app/src/components/ui/icons.tsx',
    notes: [PAIR_NOTE, 'The context ring and the loader mark stay inline (decision 3).'],
    behavior: ['The rail toggle pairs show closed, open and disabled.'],
    accessibility: ['Icons are aria-hidden; the host button names the action.'],
    usedIn: [{ label: 'Composer, QueuePanel, MicButton, SidebarToggle, SplitButton' }],
    render: () => <IconStory />,
  },
  {
    ...base,
    id: 'ui-empty-state',
    order: 1240,
    level: 'foundations',
    title: 'EmptyState',
    blurb:
      'The empty state of a pane: the draft’s density by default, and a compact density that reproduces the crew rail’s.',
    source: 'app/src/components/ui/EmptyState.tsx',
    notes: [PAIR_NOTE, 'Illustration, label, title, note and steps are slots; a slot that is not true is not passed.'],
    behavior: ['Static.'],
    accessibility: ['The illustration is aria-hidden; the title and note are real text.'],
    usedIn: [{ label: 'DraftEmpty, the empty branch, CrewRail, SessionSidebar' }],
    render: () => <EmptyStateStory />,
  },
  {
    ...base,
    id: 'ui-fields',
    order: 1250,
    level: 'foundations',
    title: 'RangeField and Segmented',
    blurb: 'The labelled range and the single-choice toggle group of the Settings dialog, as primitives.',
    source: 'app/src/components/ui/RangeField.tsx',
    notes: [PAIR_NOTE, 'The state is local; the Settings dialog uses these two components.'],
    behavior: ['Drag the range or press a segment; the readout follows.'],
    accessibility: ['The range has a label and aria-valuetext; the segmented group is labelled by its title.'],
    usedIn: [{ label: 'SettingsModal' }],
    render: () => <FieldStory />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  { file: 'ui/Chevron.tsx', order: 1200, status: 'story', story: 'ui-chevron', note: 'One chevron mark on five hosts, down when closed and up when open, in the host classes of their production sites.' },
  { file: 'ui/DisclosureHead.tsx', order: 1210, status: 'story', story: 'ui-disclosure-head', note: 'Handback, thinking, assistant-turn and task-toggle heads.' },
  { file: 'ui/icons.tsx', order: 1220, status: 'story', story: 'ui-icons', note: 'Every icon; the stop, close, chevron and send pairs keep the copied form beside it.' },
  { file: 'ui/EmptyState.tsx', order: 1230, status: 'story', story: 'ui-empty-state', note: 'Default and compact density.' },
  { file: 'ui/RangeField.tsx', order: 1240, status: 'story', story: 'ui-fields', note: 'Range field as the Settings dialog uses it.' },
  { file: 'ui/Segmented.tsx', order: 1250, status: 'story', story: 'ui-fields', note: 'Segmented group as the Settings dialog uses it.' },
  { file: 'ui/useAnchoredDisclosure.ts', order: 1260, status: 'story', story: 'ui-anchored-disclosure', note: 'Hook, shown through the story blocks.' },
]
