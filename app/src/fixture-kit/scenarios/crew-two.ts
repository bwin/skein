// The two-subagent crew column. The parent thread keeps its own events; each
// pane gets a child-only stream so the production Transcript can render the
// fork on its own (the live pane never shows the parent turn).
import type { ReplayEvent } from '../../types'
import { FIXTURE_NOW } from '../clock'
import { eventBuilders, text, toolUse } from '../events'
import {
  DOCS_PROMPT,
  DOCS_SUMMARY,
  PAIR_REQUEST,
  RELEASE_PROMPT,
} from '../shared'

const { user, assistant, toolResult, taskStarted, taskProgress, taskCompleted } =
  eventBuilders('mock-crew')

export const CREW_TWO_IDS = {
  parentTask: 'task_mock_crew_parent',
  docsTask: 'task_mock_crew_docs',
  releaseTask: 'task_mock_crew_release',
  docsTool: 'toolu_mock_crew_docs',
  releaseTool: 'toolu_mock_crew_release',
  docsRead: 'toolu_mock_crew_docs_read',
  docsBuild: 'toolu_mock_crew_docs_build',
  docsGrep: 'toolu_mock_crew_docs_grep',
  releaseRead: 'toolu_mock_crew_release_read',
  releaseGrep: 'toolu_mock_crew_release_grep',
  releasePublish: 'toolu_mock_crew_release_publish',
  releaseRun: 'toolu_mock_crew_release_run',
  parentRead: 'toolu_mock_crew_parent_read',
  parentTarget: 'toolu_mock_crew_parent_target',
} as const

/* Parent thread ------------------------------------------------------------ */

export const CREW_TWO_PARENT_EVENTS: ReplayEvent[] = [
  user(PAIR_REQUEST),
  assistant([
    text(
      'I’ll split this across two subagents: docs on one side, release script on the other. The parent thread stays here.',
    ),
    toolUse(CREW_TWO_IDS.docsTool, 'Agent', {
      description: 'Check the docs build',
      prompt: DOCS_PROMPT,
      subagent_type: 'general-purpose',
    }),
    toolUse(CREW_TWO_IDS.releaseTool, 'Agent', {
      description: 'Trace the release script',
      prompt: RELEASE_PROMPT,
      subagent_type: 'Explore',
    }),
  ]),
  taskStarted({
    taskId: CREW_TWO_IDS.docsTask,
    toolUseId: CREW_TWO_IDS.docsTool,
    description: 'Check the docs build',
    subagentType: 'general-purpose',
    prompt: DOCS_PROMPT,
  }),
  taskStarted({
    taskId: CREW_TWO_IDS.releaseTask,
    toolUseId: CREW_TWO_IDS.releaseTool,
    description: 'Trace the release script',
    subagentType: 'Explore',
    prompt: RELEASE_PROMPT,
  }),
  taskProgress({
    taskId: CREW_TWO_IDS.docsTask,
    description: 'Building the docs site',
    lastToolName: 'Bash',
    usage: { total_tokens: 15_400, tool_uses: 3, duration_ms: 6_200 },
  }),
  taskCompleted(CREW_TWO_IDS.docsTask, FIXTURE_NOW),
  assistant([
    text(
      'While the forks run, I’ll compare the docs output path with the release staging tree.',
    ),
    toolUse(CREW_TWO_IDS.parentRead, 'Read', {
      file_path: 'docs/.vitepress/config.ts',
    }),
  ]),
  toolResult(
    CREW_TWO_IDS.parentRead,
    [
      ' 3  export default defineConfig({',
      ' 4    outDir: "docs/.vitepress/dist",',
      ' 5    base: "/skein/",',
      ' 6    cleanUrls: true',
      ' 7  })',
    ].join('\n'),
  ),
  assistant([
    text(
      'The docs output lands in `docs/.vitepress/dist`; the release script only touches `dist`. They are separate trees.',
    ),
  ]),
  assistant([
    text('The upload target is the remaining path to verify.'),
    toolUse(CREW_TWO_IDS.parentTarget, 'Grep', {
      pattern: 'RELEASE_TARGET|dist',
      path: 'scripts',
    }),
  ]),
  toolResult(
    CREW_TWO_IDS.parentTarget,
    [
      'scripts/release.mjs:5: await writeFile("dist/release.json", manifest)',
      'scripts/release.mjs:6: await writeFile("dist/checksums.txt", sums)',
      'scripts/lib/publish.mjs:11: await upload(tmp, process.env.RELEASE_TARGET)',
    ].join('\n'),
  ),
  assistant([
    text(
      'Only `dist` and its staging child are written locally. The upload target is remote.',
    ),
  ]),
  assistant([
    text(
      'Docs finished clean. The release trace is still running; I’ll hold the parent answer until that report lands.',
    ),
  ]),
  taskProgress({
    taskId: CREW_TWO_IDS.releaseTask,
    description: 'Checking the dry-run gate',
    lastToolName: 'Bash',
    usage: { total_tokens: 21_100, tool_uses: 4, duration_ms: 7_800 },
  }),
]

/* Docs pane (completed) ---------------------------------------------------- */

export const CREW_TWO_DOCS_EVENTS: ReplayEvent[] = [
  user(DOCS_PROMPT),
  assistant([
    text(
      'I’ll run the docs build first, then sample the sidebar links against the generated output.',
    ),
    toolUse(CREW_TWO_IDS.docsRead, 'Read', { file_path: 'package.json' }),
  ]),
  toolResult(
    CREW_TWO_IDS.docsRead,
    [
      ' 8  "scripts": {',
      ' 9    "docs": "vitepress build docs",',
      '10    "release": "node scripts/release.mjs"',
      '11  }',
    ].join('\n'),
  ),
  assistant([
    text('The script is `vitepress build docs`. Running it now.'),
    toolUse(CREW_TWO_IDS.docsBuild, 'Bash', {
      command: 'npm run docs',
      description: 'Build the docs site',
    }),
  ]),
  toolResult(
    CREW_TWO_IDS.docsBuild,
    [
      '> vitepress build docs',
      '',
      '  vitepress v1.6.3',
      '  ✓ building client + server bundles...',
      '  ✓ rendering pages...',
      '  build complete in 3.21s.',
      '',
      '  (!) Missing base for the GitHub Pages target.',
    ].join('\n'),
  ),
  assistant([
    text(
      'Build is clean apart from the base warning. I’ll sample the navigation for broken links.',
    ),
    toolUse(CREW_TWO_IDS.docsGrep, 'Grep', {
      pattern: 'href: \'/',
      path: 'docs/.vitepress/config.ts',
    }),
  ]),
  toolResult(
    CREW_TWO_IDS.docsGrep,
    [
      "docs/.vitepress/config.ts:14: href: '/guide/'",
      "docs/.vitepress/config.ts:18: href: '/reference/'",
      "docs/.vitepress/config.ts:23: href: '/changelog/'",
    ].join('\n'),
  ),
  assistant([text(DOCS_SUMMARY)]),
]

/* Release pane (running) --------------------------------------------------- */

export const CREW_TWO_RELEASE_EVENTS: ReplayEvent[] = [
  user(RELEASE_PROMPT),
  assistant([
    text('I’ll read the release script first, then map every filesystem call.'),
    toolUse(CREW_TWO_IDS.releaseRead, 'Read', { file_path: 'scripts/release.mjs' }),
  ]),
  toolResult(
    CREW_TWO_IDS.releaseRead,
    [
      ' 1  const out = "dist"',
      ' 2  const stage = "dist/stage"',
      ' 3  await rm(stage, { recursive: true, force: true })',
      ' 4  await cp(out, stage, { recursive: true })',
      ' 5  await writeFile("dist/release.json", manifest)',
      ' 6  await writeFile("dist/checksums.txt", sums)',
      ' 7  await publish(stage)',
    ].join('\n'),
  ),
  assistant([
    text(
      'The staging copy is removed then recreated. Next I’ll confirm which writes land outside `dist`.',
    ),
    toolUse(CREW_TWO_IDS.releaseGrep, 'Grep', {
      pattern: 'writeFile|appendFile|mkdir|rm|cp',
      path: 'scripts',
    }),
  ]),
  toolResult(
    CREW_TWO_IDS.releaseGrep,
    [
      'scripts/release.mjs:3: await rm(stage, { recursive: true, force: true })',
      'scripts/release.mjs:4: await cp(out, stage, { recursive: true })',
      'scripts/release.mjs:5: await writeFile("dist/release.json", manifest)',
      'scripts/release.mjs:6: await writeFile("dist/checksums.txt", sums)',
      'scripts/lib/publish.mjs:12: await mkdir(tmp, { recursive: true })',
    ].join('\n'),
  ),
  assistant([
    text(
      'One helper under `scripts/lib` makes its own temp directory. Reading that before I call it a finding.',
    ),
    toolUse(CREW_TWO_IDS.releasePublish, 'Read', {
      file_path: 'scripts/lib/publish.mjs',
    }),
  ]),
  toolResult(
    CREW_TWO_IDS.releasePublish,
    [
      ' 8  export async function publish(stage) {',
      ' 9    const tmp = join(stage, ".publish")',
      '10    await mkdir(tmp, { recursive: true })',
      '11    await upload(tmp, process.env.RELEASE_TARGET)',
      '12  }',
    ].join('\n'),
  ),
  assistant([
    text(
      'The temp directory is inside `dist/stage`, so it stays in bounds. I’m checking the dry-run gate before I report back.',
    ),
    toolUse(CREW_TWO_IDS.releaseRun, 'Bash', {
      command: 'npm run release -- --dry-run',
      description: 'Run the release script without publishing',
    }),
  ]),
]
