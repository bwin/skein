// Data-only thinking specimens used by the storybook and the mock gallery.
// Nothing here renders or talks to a server; the real Transcript/ThinkingBlock
// renderer and the real buildModel filtering path still do the work.
import { buildModel, type ReplayModel } from '../../model'
import type { ContentBlock } from '../../types'
import { entryBuilders, modelOf, toolResultView } from '../entries'
import { eventBuilders, text } from '../events'

const { thinking, tool, prose } = entryBuilders()
const { assistant } = eventBuilders('thinking')

export const THINKING_LONG_TEXT = [
  'I need to check the exporter from the CLI entry point before touching the release script.',
  '',
  'The command table is the first authority: if a flag is not registered there, any branch behind it is unreachable from production. I will walk the re-exports after that, then compare the release staging copy against the runtime path.',
  '',
  'The preview exporter is a likely dead end. Its import list still names the manifest renderer, but the call site may have moved during the last release. I will read the file and confirm the reference before calling it unused.',
  '',
  'The legacy export is a second candidate. It stays in the graph because the index re-exports it, even when the CLI flag is missing. Removing the re-export would make the branch visibly unreachable.',
  '',
  'I should keep the verification small: one file read, one grep for the legacy flag, then a build check. No edits until the report is complete.',
].join('\n')

export const THINKING_SHORT_TEXT =
  'A short check is enough here: the result is already in the tool output.'

export const THINKING_EMPTY_TEXT = '   '
export const THINKING_REDACTED_BLOCKS = 2

const LONG = thinking(THINKING_LONG_TEXT)
const SHORT = thinking(THINKING_SHORT_TEXT)
const SHORT_TWO = thinking('One more short thought before the second group closes.')

const READ_OK = tool('Read', { file_path: 'src/export/index.ts' }, toolResultView('read ok'))
const GREP_OK = tool('Grep', { pattern: 'legacyExport' }, toolResultView('grep ok'))
const SHELL_OK = tool('Bash', { command: 'npm run build' }, toolResultView('build ok'))
const GREP_FAIL = tool(
  'Grep',
  { pattern: '--legacy-export' },
  toolResultView('grep failed: no such flag', true),
)
const WRITE_DENIED = tool(
  'Write',
  { file_path: 'src/export/index.ts' },
  toolResultView('write refused'),
)
const DENIALS: ReplayModel['denials'] = {
  [WRITE_DENIED.toolUseId]: {
    toolName: 'Write',
    message: 'Denied by policy',
  },
}

export const THINKING_STANDALONE_MODEL = modelOf([LONG, SHORT])

export const THINKING_GROUPED_MODEL = modelOf([
  LONG,
  READ_OK,
  SHORT,
  GREP_OK,
  prose('assistant', 'The grouped thoughts stay in call order inside the tool group.'),
])

export const THINKING_MIXED_MODEL = modelOf(
  [
    prose('user', 'Audit the exporter and keep the failed call visible.'),
    LONG,
    READ_OK,
    SHORT,
    GREP_FAIL,
    WRITE_DENIED,
    prose('assistant', 'The first group mixes two thoughts with three calls.'),
    SHELL_OK,
    SHORT_TWO,
    prose('assistant', 'The second group has one call and one thought.'),
  ],
  DENIALS,
)

export const THINKING_STICKY_MODEL = modelOf(
  [
    prose(
      'user',
      'Scroll the transcript and keep the group head above the thinking header until the group ends.',
    ),
    prose(
      'assistant',
      [
        'The sticky stack is not a thought-specific surface: the group head owns the first offset and the thinking header stacks below it.',
        '',
        'Both headers are ordinary block heads, so the same manager measures the open ancestors and sets only top and z-index.',
      ].join('\n'),
    ),
    LONG,
    READ_OK,
    SHORT,
    GREP_OK,
    prose('assistant', THINKING_LONG_TEXT),
    SHELL_OK,
    SHORT_TWO,
    prose(
      'assistant',
      [
        'A long tail lets the group leave the scrollport so the pinned stack can release at the container end.',
        '',
        THINKING_LONG_TEXT,
      ].join('\n'),
    ),
  ],
  DENIALS,
)

const EMPTY_BLOCKS: ContentBlock[] = [
  { type: 'thinking', thinking: '' },
  { type: 'thinking', thinking: THINKING_EMPTY_TEXT },
  { type: 'redacted_thinking', data: 'opaque-redacted-payload' },
  text('Only this answer is rendered; the empty and redacted thoughts are skipped.'),
]

/** Real buildModel output: empty and redacted blocks leave no marker rows. */
export const THINKING_EMPTY_MODEL = buildModel([assistant(EMPTY_BLOCKS)])
export const THINKING_EMPTY_SOURCE_BLOCKS = EMPTY_BLOCKS.length - 1

export const THINKING_MODEL_BY_VARIANT: Record<string, ReplayModel> = {
  collapsed: THINKING_STANDALONE_MODEL,
  expanded: THINKING_STANDALONE_MODEL,
  grouped: THINKING_GROUPED_MODEL,
  mixed: THINKING_MIXED_MODEL,
  sticky: THINKING_STICKY_MODEL,
  release: THINKING_STICKY_MODEL,
  empty: THINKING_EMPTY_MODEL,
}
