// The primary storybook session: an exporter audit as a raw stream. Turn 1
// delegates to a subagent, turn 2 plans a patch, turn 3 drafts a changelog.
import type { ReplayEvent, ResultEvent, SkeinAttachmentMeta } from '../../types'
import { minutesAgo } from '../clock'
import {
  eventBuilders,
  handback,
  text,
  toolUse,
  type MessageOptions,
} from '../events'
import { EXPORT_MAP_BASE64, EXPORT_MAP_DATA_URL } from '../images'
import {
  EXPORT_INDEX,
  LEGACY_MATCHES,
  SWEEP_DESCRIPTION,
  SWEEP_FINDINGS,
  SWEEP_PROMPT,
  SWEEP_START,
  SWEEP_SUMMARY,
  SWEEP_USAGE,
} from '../shared'
import { MODEL } from '../workspace'

const {
  user,
  assistant,
  toolResult,
  taskStarted,
  taskProgress,
  taskCompleted,
  taskNotification,
  heartbeat,
  result,
} = eventBuilders('sbx')

export const SB_SESSION_ID = 'sbx-export-audit'
export const SB_TASK_ID = 'task_sbx_exporter_scan'
export const SB_TASK_TOOL_ID = 'toolu_sbx_agent_scan'
const READ_TOOL_ID = 'toolu_sbx_read_entry'
const GREP_TOOL_ID = 'toolu_sbx_grep_legacy'
const BRANCH_READ_ID = 'toolu_sbx_branch_read'
const BRANCH_GREP_ID = 'toolu_sbx_branch_grep'
const SHELL_TOOL_ID = 'toolu_sbx_shell_release'
const WRITE_TOOL_ID = 'toolu_sbx_write_patch'
const SHOT_TOOL_ID = 'toolu_sbx_shot_preview'

export const SB_IMAGE_ATTACHMENT: SkeinAttachmentMeta = {
  id: 'sbx-attach-export-map',
  kind: 'image',
  mime: 'image/png',
  name: 'export-map.png',
  size: 3_570,
  width: 64,
  height: 64,
  previewUrl: EXPORT_MAP_DATA_URL,
}

export const SB_DOC_ATTACHMENT: SkeinAttachmentMeta = {
  id: 'sbx-attach-review-notes',
  kind: 'document',
  mime: 'text/markdown',
  name: 'review-notes.md',
  size: 3_842,
}

const SHELL_OUTPUT = [
  '$ node scripts/release.mjs --dry-run',
  'resolve version 0.1.0',
  'build dist/ (12 files, 84.2 kB)',
  'write dist/manifest.json',
  'dry run complete · nothing published',
].join('\n')

const PATCH = [
  '```diff',
  '--- a/src/export/index.ts',
  '+++ b/src/export/index.ts',
  '@@ -41,7 +41,6 @@ export function runExport(kind: string, input: string) {',
  '   return buildManifest(input)',
  ' }',
  '-export { legacyExport }',
  '```',
  '',
  'The plan keeps the runtime path untouched and removes the re-export that keeps `legacy.ts` in the graph.',
].join('\n')

/** One request of the main thread: prompt tokens, read from and added to cache. */
function request(input: number, cached = 4_200, added?: number): MessageOptions {
  return {
    usage: {
      input_tokens: input,
      cache_read_input_tokens: cached,
      ...(added === undefined ? {} : { cache_creation_input_tokens: added }),
    },
    model: MODEL,
  }
}

function turnEnd(
  uuid: string,
  turn: { turns: number; costUsd: number; durationMs: number; input: number; output: number },
): ResultEvent {
  return result({
    uuid,
    costUsd: turn.costUsd,
    turns: turn.turns,
    durationMs: turn.durationMs,
    usage: {
      input_tokens: turn.input,
      cache_read_input_tokens: 4_200,
      output_tokens: turn.output,
    },
    modelUsage: { [MODEL]: { contextWindow: 1_000_000, maxOutputTokens: 32_000 } },
  })
}

const scanTurn: ReplayEvent[] = [
  user(
    'Audit `src/export` for dead branches. Start at the CLI entry point; I only need findings, no edits.',
  ),
  assistant(
    [
      text(
        'I’ll map the exporter entry point first, then hand the branch sweep to a subagent while the parent thread stays focused.',
      ),
      toolUse(READ_TOOL_ID, 'Read', { file_path: 'src/export/index.ts' }),
    ],
    request(41_200, 900, 0),
  ),
  toolResult(READ_TOOL_ID, EXPORT_INDEX),
  assistant(
    [
      text(
        'The entry point still re-exports `legacyExport`, so I’m widening the search before I delegate the sweep.',
      ),
      toolUse(GREP_TOOL_ID, 'Grep', { pattern: 'legacyExport', path: 'src/export' }),
    ],
    request(44_800, 2_100),
  ),
  toolResult(GREP_TOOL_ID, LEGACY_MATCHES),
  assistant(
    [
      text(
        'I’ll split this: the subagent walks every export path while I keep the release notes in view.',
      ),
      toolUse(SB_TASK_TOOL_ID, 'Agent', {
        description: SWEEP_DESCRIPTION,
        prompt: SWEEP_PROMPT,
        subagent_type: 'Explore',
      }),
    ],
    request(47_300, 3_400),
  ),
  taskStarted({
    taskId: SB_TASK_ID,
    toolUseId: SB_TASK_TOOL_ID,
    description: SWEEP_DESCRIPTION,
    subagentType: 'Explore',
    prompt: SWEEP_PROMPT,
    model: MODEL,
    effort: 'high',
  }),
  assistant(
    [
      text(SWEEP_START),
      toolUse(BRANCH_READ_ID, 'Read', { file_path: 'src/export/manifest.ts' }),
    ],
    { parent: SB_TASK_TOOL_ID },
  ),
  toolResult(
    BRANCH_READ_ID,
    [
      ' 1  export function buildManifest(input: string) {',
      ' 2    return { version: 1, input }',
      ' 3  }',
    ].join('\n'),
    { parent: SB_TASK_TOOL_ID },
  ),
  taskProgress({
    taskId: SB_TASK_ID,
    description: 'Reading exporter entry points',
    lastToolName: 'Read',
    usage: SWEEP_USAGE.read,
  }),
  assistant(
    [toolUse(BRANCH_GREP_ID, 'Grep', { pattern: 'legacyExport', path: 'src/export' })],
    { parent: SB_TASK_TOOL_ID },
  ),
  toolResult(BRANCH_GREP_ID, LEGACY_MATCHES, { parent: SB_TASK_TOOL_ID }),
  taskProgress({
    taskId: SB_TASK_ID,
    description: 'Searching for legacyExport',
    lastToolName: 'Grep',
    usage: SWEEP_USAGE.grep,
  }),
  heartbeat(SB_TASK_TOOL_ID, 31),
  toolResult(
    SB_TASK_TOOL_ID,
    handback(SWEEP_SUMMARY, SWEEP_USAGE.done, SB_TASK_ID),
  ),
  taskCompleted(SB_TASK_ID, minutesAgo(1)),
  taskNotification(SB_TASK_ID, SWEEP_SUMMARY, SWEEP_USAGE.done),
  assistant(
    [
      text(
        [
          ...SWEEP_FINDINGS,
          '',
          'No code changed. Want me to turn that into a patch plan?',
        ].join('\n'),
      ),
    ],
    request(53_100),
  ),
  turnEnd('sbx-result-scan', {
    turns: 1,
    costUsd: 0.148,
    durationMs: 18_200,
    input: 53_100,
    output: 921,
  }),
]

/** Events up to the running subagent's second call: no hand-back yet. */
export const SB_RUNNING_EVENT_COUNT = 12

const patchTurn: ReplayEvent[] = [
  user(
    'The scan found three dead paths. Sketch a patch plan and keep the diff small; I’ll review before you edit.',
    { attachments: [SB_IMAGE_ATTACHMENT, SB_DOC_ATTACHMENT] },
  ),
  assistant(
    [
      text(
        [
          'Here’s the smallest safe cleanup, in one pass.',
          '',
          '1. Delete the `legacyExport` re-export in `src/export/index.ts`.',
          '2. Drop the unused `renderManifest` import in `preview.ts`.',
          '3. Leave the CLI flag alone until the command table can register it.',
          '',
          PATCH,
        ].join('\n'),
      ),
      toolUse(WRITE_TOOL_ID, 'Write', {
        file_path: 'docs/patch-plan.md',
        content: PATCH,
      }),
    ],
    request(55_400),
  ),
  toolResult(WRITE_TOOL_ID, 'Wrote 14 lines to docs/patch-plan.md'),
  assistant(
    [
      text('Before I close the turn, a dry run confirms the release path is untouched.'),
      toolUse(SHELL_TOOL_ID, 'Bash', { command: 'node scripts/release.mjs --dry-run' }),
    ],
    request(55_800),
  ),
  toolResult(SHELL_TOOL_ID, SHELL_OUTPUT),
  assistant(
    [toolUse(SHOT_TOOL_ID, 'Read', { file_path: 'docs/preview.png' })],
    request(55_900),
  ),
  toolResult(SHOT_TOOL_ID, [
    {
      type: 'image',
      source: {
        type: 'base64',
        media_type: 'image/png',
        data: EXPORT_MAP_BASE64,
      },
    },
  ]),
  assistant(
    [
      text(
        'The plan is on disk at `docs/patch-plan.md`. The dry run completed with nothing published, and the preview capture above is the only image the turn touched.',
      ),
    ],
    request(56_100),
  ),
  turnEnd('sbx-result-patch', {
    turns: 2,
    costUsd: 0.209,
    durationMs: 11_800,
    input: 56_100,
    output: 604,
  }),
]

const changelogTurn: ReplayEvent[] = [
  user(
    'Draft a changelog entry for the cleanup. Keep it terse and mention that no runtime code changed.',
  ),
  assistant(
    [
      text(
        [
          '### Changelog',
          '',
          'Removed a dead legacy re-export and an unused manifest import. No runtime behaviour changed; the CLI flag is untouched.',
        ].join('\n'),
      ),
    ],
    request(57_200),
  ),
  turnEnd('sbx-result-changelog', {
    turns: 3,
    costUsd: 0.234,
    durationMs: 8_400,
    input: 57_200,
    output: 280,
  }),
]

export const SB_RAW_EVENTS: ReplayEvent[] = [
  ...scanTurn,
  ...patchTurn,
  ...changelogTurn,
]
