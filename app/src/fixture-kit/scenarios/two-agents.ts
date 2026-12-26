// Two subagents in parallel: the docs check is done, the release trace runs.
import type { ReplayEvent, TaskUsage } from '../../types'
import { FIXTURE_NOW } from '../clock'
import { eventBuilders, handback, text, toolUse } from '../events'
import {
  DOCS_PROMPT,
  DOCS_SUMMARY,
  PAIR_REQUEST,
  RELEASE_PROMPT,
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
} = eventBuilders('mock-pair')

const PAIR_A_TASK = 'task_mock_pair_docs'
const PAIR_A_TOOL = 'toolu_mock_pair_docs'
const PAIR_B_TASK = 'task_mock_pair_release'
const PAIR_B_TOOL = 'toolu_mock_pair_release'
const PAIR_A_READ = 'toolu_mock_pair_docs_read'
const PAIR_B_READ = 'toolu_mock_pair_release_read'
const PAIR_B_GREP = 'toolu_mock_pair_release_grep'

const PAIR_A_USAGE: TaskUsage = {
  total_tokens: 15_400,
  tool_uses: 1,
  duration_ms: 6_200,
}

const twoAgentsEvents: ReplayEvent[] = [
  user(PAIR_REQUEST),
  assistant([
    text(
      'I’ll split this: one agent checks the docs pipeline, one checks the release script.',
    ),
    toolUse(PAIR_A_TOOL, 'Agent', {
      description: 'Check the docs build',
      prompt: DOCS_PROMPT,
      subagent_type: 'general-purpose',
    }),
    toolUse(PAIR_B_TOOL, 'Agent', {
      description: 'Trace the release script',
      prompt: RELEASE_PROMPT,
      subagent_type: 'Explore',
    }),
  ]),
  taskStarted({
    taskId: PAIR_A_TASK,
    toolUseId: PAIR_A_TOOL,
    description: 'Check the docs build',
    subagentType: 'general-purpose',
    prompt: DOCS_PROMPT,
  }),
  taskStarted({
    taskId: PAIR_B_TASK,
    toolUseId: PAIR_B_TOOL,
    description: 'Trace the release script',
    subagentType: 'Explore',
    prompt: RELEASE_PROMPT,
  }),
  assistant(
    [toolUse(PAIR_A_READ, 'Read', { file_path: 'package.json' })],
    { parent: PAIR_A_TOOL },
  ),
  toolResult(
    PAIR_A_READ,
    '{\n  "scripts": {\n    "docs": "vitepress build docs",\n    "release": "node scripts/release.mjs"\n  }\n}',
    { parent: PAIR_A_TOOL },
  ),
  assistant(
    [toolUse(PAIR_B_READ, 'Read', { file_path: 'scripts/release.mjs' })],
    { parent: PAIR_B_TOOL },
  ),
  toolResult(
    PAIR_B_READ,
    [
      ' 1  const out = "dist"',
      ' 2  const stage = "dist/stage"',
      ' 3  await rm(stage, { recursive: true, force: true })',
      ' 4  await cp(out, stage, { recursive: true })',
      ' 5  await writeFile("dist/release.json", manifest)',
    ].join('\n'),
    { parent: PAIR_B_TOOL },
  ),
  taskProgress({
    taskId: PAIR_A_TASK,
    description: 'Reading the docs build script',
    lastToolName: 'Read',
    usage: { total_tokens: 9_800, tool_uses: 1, duration_ms: 3_100 },
  }),
  taskProgress({
    taskId: PAIR_B_TASK,
    description: 'Tracing release steps',
    lastToolName: 'Read',
    usage: { total_tokens: 12_600, tool_uses: 1, duration_ms: 4_200 },
  }),
  taskCompleted(PAIR_A_TASK, FIXTURE_NOW),
  taskNotification(PAIR_A_TASK, DOCS_SUMMARY, PAIR_A_USAGE),
  toolResult(PAIR_A_TOOL, handback(DOCS_SUMMARY, PAIR_A_USAGE, PAIR_A_TASK)),
  assistant(
    [
      toolUse(PAIR_B_GREP, 'Grep', {
        pattern: 'writeFile|appendFile|mkdir',
        path: 'scripts/release.mjs',
      }),
    ],
    { parent: PAIR_B_TOOL },
  ),
  toolResult(
    PAIR_B_GREP,
    [
      'scripts/release.mjs:5: await writeFile("dist/release.json", manifest)',
      'scripts/release.mjs:9: await writeFile("dist/checksums.txt", sums)',
    ].join('\n'),
    { parent: PAIR_B_TOOL },
  ),
  taskProgress({
    taskId: PAIR_B_TASK,
    description: 'Checking writes outside dist',
    lastToolName: 'Grep',
    usage: { total_tokens: 21_100, tool_uses: 2, duration_ms: 7_800 },
  }),
]

export const twoAgentsScenario: MockScenario = {
  id: 'two-agents',
  group: 'subagents',
  kind: 'session',
  title: 'Two subagents',
  blurb:
    'Both forks are visible in the crew: the docs agent is done, the release agent is still running. The parent turn stays in flight.',
  meta: sessionMeta({
    id: 'mock-pair-7b8d3a10',
    title: 'Docs build + release script in parallel',
    costUsd: 0.688,
    agents: 2,
  }),
  views: [
    {
      id: 'two',
      label: 'one running · one done',
      hint: 'two task_started events, one notification',
      events: twoAgentsEvents,
      status: 'working',
      requesting: true,
    },
  ],
  notes: ['crew active count 1', 'completed hand-back', 'parent turn open'],
}
