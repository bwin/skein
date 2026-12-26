// A background agent: the parent turn ends on an async ACK, the report lands
// later as a notification.
import type { ReplayEvent, TaskUsage } from '../../types'
import { FIXTURE_NOW } from '../clock'
import { eventBuilders, taskOutputFile, text, toolUse } from '../events'
import { MODEL, sessionMeta } from '../workspace'
import type { MockScenario } from './types'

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
} = eventBuilders('mock-background')

const BG_TASK = 'task_mock_bg_audit'
const BG_TOOL = 'toolu_mock_bg_audit'
const BG_READ = 'toolu_mock_bg_read'
const BG_PROMPT =
  'Run a full dependency audit across the workspace. Summarise vulnerable packages and the shortest safe upgrade path. Do not edit package.json.'
const BG_SUMMARY = [
  '## Dependency audit',
  '',
  'Scanned 412 packages. Two direct dependencies are out of date, but only `tar-fs@2.1.1` has a published advisory.',
  '',
  '1. Upgrade `tar-fs` to `2.1.3` in the release tooling.',
  '2. Re-run `npm ls tar-fs`; the transitive copy under `electron-builder` resolves separately.',
  '',
  'No files changed.',
].join('\n')
const BG_USAGE: TaskUsage = {
  total_tokens: 24_770,
  tool_uses: 3,
  duration_ms: 52_000,
}
const BG_ACK = {
  isAsync: true,
  status: 'async_launched',
  agentId: BG_TASK,
  description: 'Audit dependency tree',
  resolvedModel: MODEL,
  prompt: BG_PROMPT,
  outputFile: taskOutputFile(BG_TASK),
}

const backgroundAck: ReplayEvent[] = [
  user(
    'Run a full dependency audit in the background and keep this thread free.',
  ),
  assistant([
    text(
      'I’ll launch the audit in the background, then leave this turn open for other work.',
    ),
    toolUse(BG_TOOL, 'Agent', {
      description: 'Audit dependency tree',
      prompt: BG_PROMPT,
      subagent_type: 'general-purpose',
      run_in_background: true,
    }),
  ]),
  taskStarted({
    taskId: BG_TASK,
    toolUseId: BG_TOOL,
    description: 'Audit dependency tree',
    subagentType: 'general-purpose',
    prompt: BG_PROMPT,
    isBackgrounded: true,
  }),
  toolResult(
    BG_TOOL,
    'Agent launched in the background. You will be notified when it reports.',
    { toolUseResult: BG_ACK },
  ),
  assistant([
    text(
      'The audit is running asynchronously. I’ll surface the report when the notification lands.',
    ),
  ]),
  result({ costUsd: 0.061, turns: 1, durationMs: 9_100 }),
]

const backgroundNotification: ReplayEvent[] = [
  heartbeat(BG_TOOL, 34),
  taskProgress({
    taskId: BG_TASK,
    description: 'Scanning 412 packages',
    lastToolName: 'Bash',
    usage: { total_tokens: 9_800, tool_uses: 1, duration_ms: 34_000 },
  }),
  assistant(
    [toolUse(BG_READ, 'Read', { file_path: 'package-lock.json' })],
    { parent: BG_TOOL },
  ),
  toolResult(
    BG_READ,
    '{\n  "packages": {\n    "node_modules/tar-fs": { "version": "2.1.1" },\n    "node_modules/electron-builder": { "version": "26.0.12" }\n  }\n}',
    { parent: BG_TOOL },
  ),
  taskCompleted(BG_TASK, FIXTURE_NOW),
  taskNotification(BG_TASK, BG_SUMMARY, BG_USAGE),
  assistant([
    text(
      'The background audit finished. The only actionable item is `tar-fs@2.1.1` in the release tooling; the full report is in the fork card.',
    ),
  ]),
  result({ costUsd: 0.094, turns: 1, durationMs: 4_200 }),
]

export const backgroundScenario: MockScenario = {
  id: 'background',
  group: 'subagents',
  kind: 'session',
  title: 'Background agent',
  blurb:
    'The parent turn ends on an async ACK. Advance the scenario to deliver the later task_notification; the ACK is not the child’s answer.',
  meta: sessionMeta({
    id: 'mock-bg-2e6f4a88',
    title: 'Dependency audit in the background',
    costUsd: 0.204,
    agents: 1,
    minutesAgo: 7,
  }),
  views: [
    {
      id: 'ack',
      label: 'async ACK',
      hint: 'tool_use_result.status = async_launched; turn result already arrived',
      events: backgroundAck,
      status: 'active',
      requesting: false,
    },
    {
      id: 'notification',
      label: 'notification',
      hint: 'task_notification arrives after the parent turn ends',
      events: [...backgroundAck, ...backgroundNotification],
      status: 'active',
      requesting: false,
    },
  ],
  advanceLabel: 'deliver notification',
  notes: ['ACK is not the answer', 'crew status launched → done', 'later turn reads the report'],
}
