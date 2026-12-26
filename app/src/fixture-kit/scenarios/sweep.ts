// One foreground subagent: still running, and after its report.
import type { ReplayEvent } from '../../types'
import { FIXTURE_NOW } from '../clock'
import { eventBuilders, handback, text, toolUse } from '../events'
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
import { sessionMeta } from '../workspace'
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
} = eventBuilders('mock-sweep')

const RUN_TASK = 'task_mock_export_sweep'
const RUN_TOOL = 'toolu_mock_export_sweep'
const RUN_READ = 'toolu_mock_export_read'
const RUN_GREP = 'toolu_mock_export_grep'

const runningBase: ReplayEvent[] = [
  user(
    'Audit `src/export` for dead branches. Start at the CLI entry point and tell me which files and flags are still reachable.',
  ),
  assistant([
    text(
      'I’ll map the exporter entry point first, then hand the branch sweep to a subagent while I keep the parent thread focused.',
    ),
    toolUse(RUN_TOOL, 'Agent', {
      description: SWEEP_DESCRIPTION,
      prompt: SWEEP_PROMPT,
      subagent_type: 'Explore',
    }),
  ]),
  taskStarted({
    taskId: RUN_TASK,
    toolUseId: RUN_TOOL,
    description: SWEEP_DESCRIPTION,
    subagentType: 'Explore',
    prompt: SWEEP_PROMPT,
  }),
  assistant(
    [
      text(SWEEP_START),
      toolUse(RUN_READ, 'Read', { file_path: 'src/export/index.ts' }),
    ],
    { parent: RUN_TOOL },
  ),
  toolResult(RUN_READ, EXPORT_INDEX, { parent: RUN_TOOL }),
  taskProgress({
    taskId: RUN_TASK,
    description: 'Reading exporter entry points',
    lastToolName: 'Read',
    usage: SWEEP_USAGE.read,
  }),
  heartbeat(RUN_TOOL, 31),
  assistant(
    [toolUse(RUN_GREP, 'Grep', { pattern: 'legacyExport', path: 'src/export' })],
    { parent: RUN_TOOL },
  ),
  toolResult(RUN_GREP, LEGACY_MATCHES, { parent: RUN_TOOL }),
  taskProgress({
    taskId: RUN_TASK,
    description: 'Searching for legacyExport',
    lastToolName: 'Grep',
    usage: SWEEP_USAGE.grep,
  }),
]

const runningCompleted: ReplayEvent[] = [
  toolResult(RUN_TOOL, handback(SWEEP_SUMMARY, SWEEP_USAGE.done, RUN_TASK)),
  taskCompleted(RUN_TASK, FIXTURE_NOW),
  taskNotification(RUN_TASK, SWEEP_SUMMARY, SWEEP_USAGE.done),
  assistant([
    text(
      [
        ...SWEEP_FINDINGS,
        '',
        'No code changed. Want me to remove them next?',
      ].join('\n'),
    ),
  ]),
  result({ costUsd: 0.148, turns: 1, durationMs: 18_200 }),
]

export const runningScenario: MockScenario = {
  id: 'running',
  group: 'subagents',
  kind: 'session',
  title: 'Running subagent',
  blurb:
    'Parent prompt, Agent tool_use and a live fork. The crew card shows the running status and is driven by task_progress plus a 30s heartbeat.',
  meta: sessionMeta({
    id: 'mock-run-4f2a91c7',
    title: 'Audit exporter dead branches',
    costUsd: 0.412,
    agents: 1,
  }),
  openFirstTask: true,
  views: [
    {
      id: 'running',
      label: 'running',
      hint: 'task_started + task_progress, no notification yet',
      events: runningBase,
      status: 'working',
      requesting: true,
    },
    {
      id: 'completed',
      label: 'completed',
      hint: 'advance adds task_updated + task_notification',
      events: [...runningBase, ...runningCompleted],
      status: 'active',
      requesting: false,
    },
  ],
  advanceLabel: 'complete the task',
  notes: [
    'foreground fork',
    'tool_progress heartbeat at 31s',
    'branch text is forwarded',
    'working status · live progress',
  ],
}

export const completedScenario: MockScenario = {
  id: 'completed',
  group: 'subagents',
  kind: 'session',
  title: 'Completed subagent',
  blurb:
    'The notification summary is rendered once as the hand-back. The crew card is green and the parent’s final answer follows the report.',
  meta: sessionMeta({
    id: 'mock-done-91c3de20',
    title: 'Sweep exporter and report back',
    agents: 1,
    minutesAgo: 12,
  }),
  views: [
    {
      id: 'completed',
      label: 'completed',
      hint: 'task_notification summary + final result',
      events: [...runningBase, ...runningCompleted],
      status: 'active',
      requesting: false,
    },
  ],
  notes: ['hand-back closed to its header', 'crew card done', 'parent final answer'],
}
