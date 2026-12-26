import { SESSION_EMPTY } from '../../components/shell/empty-content'
import { TaskPrompt, Transcript } from '../../components/Transcript'
import { SB_MODEL } from '../../fixture-kit/specimens/audit-models'
import { depthTwoScenario } from '../../fixture-kit/scenarios/depth-two'
import { buildModel } from '../../model'
import type { CoverageRow, Ordered, Story, StoryContext } from './types'

const NESTED_MODEL = buildModel(depthTwoScenario.views[0].events ?? [])
const OUTER_TASK = Object.values(NESTED_MODEL.tasks).find(
  (task) => task.spawnDepth === 1,
)

function PaneStory({ variant }: StoryContext) {
  if (variant === 'empty') {
    return (
      <div className="sb-transcript-frame">
        <Transcript model={SB_MODEL} entries={[]} empty={SESSION_EMPTY} onFocus={() => {}} />
      </div>
    )
  }
  if (!OUTER_TASK) return <div className="sb-note">Fixture task is unavailable.</div>
  const { prompt, toolUseId, spawnDepth } = OUTER_TASK
  return (
    <div className="sb-transcript-frame">
      <Transcript
        model={NESTED_MODEL}
        entries={NESTED_MODEL.branches[toolUseId].entries}
        baseDepth={variant === 'pane' ? spawnDepth : undefined}
        leading={<TaskPrompt text={prompt} toolUseId={toolUseId} />}
        onFocus={() => {}}
      />
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'transcript-pane',
    order: 1500,
    level: 'views',
    title: 'Transcript of a pane',
    blurb:
      'What a pane passes to the shared Transcript: its own depth, the task prompt above the entries, and the words of the empty state.',
    source: 'app/src/components/Transcript.tsx',
    variants: [
      { id: 'pane', label: 'subagent pane', hint: 'baseDepth = the agent’s own depth' },
      { id: 'absolute', label: 'without baseDepth' },
      { id: 'empty', label: 'empty content' },
    ],
    layout: 'transcript',
    previewHeight: 320,
    canvasHeight: 620,
    notes: [
      'Card or rollup is decided relative to the viewed agent: with `baseDepth` its own subagent is a card. Without it the depth counts from the main session, and the same subagent is a rollup row.',
      'TaskPrompt is the one block for a subagent’s prompt: the task card and the subagent pane both show it, as a user message.',
      'The `empty` prop holds the slots of EmptyState; without it the transcript says its default text.',
    ],
    behavior: ['The prompt is not an entry: it has no turn and no footer.'],
    accessibility: ['The illustration is decorative and hidden from assistive tech.'],
    usedIn: [{ label: 'SessionView', href: '#/views/session-view' }],
    render: (context) => <PaneStory {...context} />,
  },
]

const part = (
  file: string,
  order: number,
  story: string,
  note: string,
): Ordered<CoverageRow> => ({
  file: `transcript/${file}`,
  order,
  status: 'parent',
  note: `${note} Shown in the ${story} story.`,
})

export const coverage: Ordered<CoverageRow>[] = [
  part('AssistantHalfTurn.tsx', 1500, 'transcript', 'Header and body of one half-turn.'),
  part('BlockChevron.tsx', 1505, 'tool-row', 'The chevron of every block head.'),
  part('EntryList.tsx', 1510, 'transcript', 'One list of entries, root or nested.'),
  part('RollupRow.tsx', 1515, 'transcript-pane', 'A subagent of a subagent.'),
  {
    file: 'transcript/TaskCard.tsx',
    order: 1520,
    status: 'story',
    story: 'task-card',
    note: 'Completed, branch open, prompt open and running.',
  },
  part('TaskKicker.tsx', 1525, 'task-card', 'First line of the card.'),
  {
    file: 'transcript/TaskPrompt.tsx',
    order: 1530,
    status: 'story',
    story: 'transcript-pane',
    note: "Above the entries of a pane, and in the task card.",
  },
  part('TaskSections.tsx', 1535, 'task-card', 'Prompt and branch disclosures.'),
  {
    file: 'transcript/TextEntryView.tsx',
    order: 1540,
    status: 'story',
    story: 'text-entry',
    note: 'User and assistant text, queue badges, attachments.',
  },
  part('ToolGroup.tsx', 1545, 'tool-group-header', 'Consecutive calls and thoughts.'),
  part('ToolResult.tsx', 1550, 'tool-row', 'Command and result sections.'),
  {
    file: 'transcript/ToolRow.tsx',
    order: 1555,
    status: 'story',
    story: 'tool-row',
    note: 'Success, running, error, long and image results.',
  },
  {
    file: 'transcript/TurnFooterView.tsx',
    order: 1560,
    status: 'story',
    story: 'turn-footer',
    note: 'The metadata line of a turn.',
  },
  part('UserMessage.tsx', 1565, 'text-entry', 'The clamped user row and its gutter.'),
]
