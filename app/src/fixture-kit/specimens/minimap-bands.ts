// A finished agent that handed its report back, for the minimap's hand-back band:
// a main-session model, and its task fills a subagent pane.
import { buildModel, type ReplayModel, type TaskInfo } from '../../model'
import type { ReplayEvent, TaskUsage } from '../../types'
import { FIXTURE_NOW } from '../clock'
import { eventBuilders, handback, text, toolUse } from '../events'
import { DOCS_PROMPT, PAIR_REQUEST } from '../shared'

const { user, assistant, toolResult, taskStarted, taskCompleted, taskNotification } =
  eventBuilders('sbx-bands')

const DONE_TASK = 'task_sbx_bands_done'
const DONE_TOOL = 'toolu_sbx_bands_done'

export const SB_BANDS_DONE_TOOL_ID = DONE_TOOL

const REPORT = [
  '## Release script',
  '',
  'Five steps touch the filesystem; four stay inside `dist`.',
  '',
  '1. `rm dist/stage` clears the staging folder.',
  '2. `cp dist dist/stage` copies the build output.',
  '3. `writeFile dist/release.json` writes the manifest.',
  '4. `writeFile dist/checksums.txt` writes the checksums.',
  '',
  'The fifth step writes `release-notes.md` in the repository root, outside `dist`.',
  'Nothing else leaves the folder. No files were changed by this check.',
].join('\n')

const REPORT_USAGE: TaskUsage = { total_tokens: 18_200, tool_uses: 2, duration_ms: 9_400 }

const finished: ReplayEvent[] = [
  user(PAIR_REQUEST),
  assistant([
    text('I’ll have an agent trace the release script and report back.'),
    toolUse(DONE_TOOL, 'Agent', {
      description: 'Trace the release script',
      prompt: DOCS_PROMPT,
      subagent_type: 'Explore',
    }),
  ]),
  taskStarted({
    taskId: DONE_TASK,
    toolUseId: DONE_TOOL,
    description: 'Trace the release script',
    subagentType: 'Explore',
    prompt: DOCS_PROMPT,
  }),
  assistant([toolUse('toolu_sbx_bands_read', 'Read', { file_path: 'scripts/release.mjs' })], {
    parent: DONE_TOOL,
  }),
  toolResult('toolu_sbx_bands_read', ' 1  const out = "dist"', { parent: DONE_TOOL }),
  taskCompleted(DONE_TASK, FIXTURE_NOW),
  taskNotification(DONE_TASK, REPORT, REPORT_USAGE),
  toolResult(DONE_TOOL, handback(REPORT, REPORT_USAGE, DONE_TASK)),
]

export const SB_BANDS_DONE: ReplayModel = buildModel(finished)
export const SB_BANDS_DONE_TASK: TaskInfo | undefined =
  SB_BANDS_DONE.tasksByToolUseId[DONE_TOOL]
