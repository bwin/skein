// A nested agent: A spawns B, both report back.
import type { ReplayEvent, TaskUsage } from '../../types'
import { FIXTURE_NOW } from '../clock'
import { eventBuilders, handback, text, toolUse } from '../events'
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
} = eventBuilders('mock-depth')

const DEEP_A_TASK = 'task_mock_deep_loader'
const DEEP_A_TOOL = 'toolu_mock_deep_loader'
const DEEP_B_TASK = 'task_mock_deep_schema'
const DEEP_B_TOOL = 'toolu_mock_deep_schema'
const DEEP_B_READ = 'toolu_mock_deep_schema_read'
const DEEP_A_PROMPT =
  'Map the config loader and the schema generator it depends on. I need the call order and the files I would touch to add a new field.'
const DEEP_B_PROMPT =
  'Trace src/config/schema.ts. Identify the validator factory, where defaults are supplied, and every file a new field must touch.'
const DEEP_B_SUMMARY = [
  '## Schema generator',
  '',
  '`src/config/schema.ts` builds validators from the `ConfigField` union. The loader calls `parseSchema` before `normalizeEnv`, so a new field needs:',
  '',
  '1. a `ConfigField` entry in `schema.ts:18`',
  '2. a default in `defaults.ts:42`',
  '3. a fixture in `src/config/__tests__/schema.test.ts`',
].join('\n')
const DEEP_A_SUMMARY = [
  '## Loader call order',
  '',
  '1. `loadConfig` reads the file and merges environment overrides.',
  '2. `parseSchema` validates the merged object.',
  '3. `normalizeEnv` rewrites the three legacy aliases.',
  '',
  'The nested schema branch confirmed the validator list; no files changed.',
].join('\n')
const DEEP_B_USAGE: TaskUsage = {
  total_tokens: 9_300,
  tool_uses: 1,
  duration_ms: 4_800,
}
const DEEP_A_USAGE: TaskUsage = {
  total_tokens: 18_200,
  tool_uses: 3,
  duration_ms: 24_000,
}

const depthTwoEvents: ReplayEvent[] = [
  user(
    'Map the config loader and the schema generator it depends on. I need the call order and the files I’d touch to add a new field.',
  ),
  assistant([
    text(
      'I’ll trace the loader first; if schema generation is separate, I’ll delegate that branch.',
    ),
    toolUse(DEEP_A_TOOL, 'Agent', {
      description: 'Map the config loader',
      prompt: DEEP_A_PROMPT,
      subagent_type: 'Explore',
    }),
  ]),
  taskStarted({
    taskId: DEEP_A_TASK,
    toolUseId: DEEP_A_TOOL,
    description: 'Map the config loader',
    subagentType: 'Explore',
    prompt: DEEP_A_PROMPT,
  }),
  assistant(
    [
      text(
        'The loader delegates field validation to the schema module. Sending that branch to a nested agent.',
      ),
      toolUse(DEEP_B_TOOL, 'Agent', {
        description: 'Trace the schema generator',
        prompt: DEEP_B_PROMPT,
        subagent_type: 'Explore',
      }),
    ],
    { parent: DEEP_A_TOOL },
  ),
  taskStarted({
    taskId: DEEP_B_TASK,
    toolUseId: DEEP_B_TOOL,
    description: 'Trace the schema generator',
    subagentType: 'Explore',
    spawnDepth: 2,
    prompt: DEEP_B_PROMPT,
    parentTaskId: DEEP_A_TASK,
  }),
  assistant(
    [toolUse(DEEP_B_READ, 'Read', { file_path: 'src/config/schema.ts' })],
    { parent: DEEP_B_TOOL },
  ),
  toolResult(
    DEEP_B_READ,
    [
      ' 1  export type ConfigField =',
      ' 2    | { key: "workspace"; kind: "path" }',
      ' 3    | { key: "permissionMode"; kind: "enum"; values: [...] }',
      ' 4',
      ' 5  export function parseSchema(input: unknown) {',
      ' 6    return fields.reduce((acc, field) => validate(acc, field), input)',
      ' 7  }',
    ].join('\n'),
    { parent: DEEP_B_TOOL },
  ),
  taskProgress({
    taskId: DEEP_B_TASK,
    description: 'Reading the schema generator',
    lastToolName: 'Read',
    usage: { total_tokens: 4_600, tool_uses: 1, duration_ms: 1_800 },
  }),
  heartbeat(DEEP_B_TOOL, 22),
  taskCompleted(DEEP_B_TASK, FIXTURE_NOW),
  taskNotification(DEEP_B_TASK, DEEP_B_SUMMARY, DEEP_B_USAGE),
  toolResult(
    DEEP_B_TOOL,
    handback(DEEP_B_SUMMARY, DEEP_B_USAGE, DEEP_B_TASK),
    { parent: DEEP_A_TOOL },
  ),
  taskProgress({
    taskId: DEEP_A_TASK,
    description: 'Mapping loader to schema',
    lastToolName: 'Agent',
    usage: { total_tokens: 14_100, tool_uses: 2, duration_ms: 17_500 },
  }),
  taskCompleted(DEEP_A_TASK, FIXTURE_NOW),
  taskNotification(DEEP_A_TASK, DEEP_A_SUMMARY, DEEP_A_USAGE),
  toolResult(
    DEEP_A_TOOL,
    handback(DEEP_A_SUMMARY, DEEP_A_USAGE, DEEP_A_TASK),
  ),
  assistant([
    text(
      [
        'The loader is a three-step pipeline: read + merge, schema validation, then environment normalization.',
        '',
        'To add a field, touch `schema.ts`, `defaults.ts` and the schema fixture; the nested agent lists the exact lines. The loader itself does not need a change.',
      ].join('\n'),
    ),
  ]),
  result({ costUsd: 0.231, turns: 1, durationMs: 26_800 }),
]

export const depthTwoScenario: MockScenario = {
  id: 'depth-2',
  group: 'subagents',
  kind: 'session',
  title: 'Depth 2 nested agent',
  blurb:
    'Agent A spawns agent B. The parent branch is expanded so B renders as an inline roll-up; focus B to see the two-level breadcrumb.',
  meta: sessionMeta({
    id: 'mock-deep-5a1c9b30',
    title: 'Map config loader and schema generator',
    agents: 2,
    minutesAgo: 22,
  }),
  views: [
    {
      id: 'nested',
      label: 'depth 2',
      hint: 'roll-up inside A’s branch + focus breadcrumb',
      events: depthTwoEvents,
      status: 'active',
      requesting: false,
    },
  ],
  openFirstTask: true,
  quickFocus: { taskId: DEEP_B_TASK, label: 'open depth-2 focus' },
  notes: ['spawn_depth 2', 'inline roll-up', 'main › A › B breadcrumb'],
}
