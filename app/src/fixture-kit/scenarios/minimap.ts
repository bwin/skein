// Minimap scenarios: 132 turn labels, and every treatment on one rail.
import type { ReplayEvent } from '../../types'
import { eventBuilders, text, toolUse } from '../events'
import {
  EXPORT_FILES,
  MINIMAP_AGREED,
  MINIMAP_MAPPED,
  MINIMAP_PLAN,
  MINIMAP_PLAN_REQUEST,
  edgeTurnEvents,
} from '../shared'
import { sessionMeta } from '../workspace'
import type { MockScenario } from './types'

const { user, assistant, toolResult, result } = eventBuilders('mock-minimap')

export const turnLabelEdgesScenario: MockScenario = {
  id: 'minimap-turn-edges',
  group: 'components',
  kind: 'session',
  title: 'Minimap turn-label edges',
  blurb:
    '132 full turns in the real SessionMinimap at the 0.020× target; the short map fills the rail with label 1 at the top and label 132 at the bottom, 3-digit numbers, every label with a 2px tick, and the 4px edge clip margin. User and assistant previews share the same full-turn number, and the real 44px compact ComposerDock stays folded at the bottom. The turn-mode buttons above drive Visible / On hover / Hidden without moving the track. No session API, no model call.',
  meta: sessionMeta({
    id: 'mock-turn-edges-132a',
    title: 'Audit 132 turns of exporter drift',
    costUsd: 1.284,
    status: 'active',
    minutesAgo: 1,
  }),
  showCrew: false,
  settings: { minimapScale: 0.02 },
  turnModeSwitch: true,
  views: [
    {
      id: 'edges',
      label: '1…132',
      hint: 'scroll top/end · 3-digit labels · 2px ticks · 44px compact composer',
      events: edgeTurnEvents('mock-edge'),
      status: 'active',
      requesting: false,
    },
  ],
  notes: [
    '132 full user turns',
    '0.020× target · full map',
    'labels 1…132 · no leading zeros',
    '2px tick · 4px clip margin',
    'assistant shares turn N',
    'legend foot counts 132 turns',
    'real minimap · real compact composer',
    '44px composer bar',
    'mode switch · track fixed',
    'no API · no storage',
  ],
}
const READ = 'toolu_mock_mm_read'
const GREP = 'toolu_mock_mm_grep'
const GLOB = 'toolu_mock_mm_glob'
const CHECK = 'toolu_mock_mm_check'
const PLAN = 'toolu_mock_mm_plan'

const combinedEvents: ReplayEvent[] = [
  user(
    'Audit the exporter for dead branches, keep the report short, and leave the release script alone.',
  ),
  assistant([text(MINIMAP_MAPPED)]),
  assistant([
    toolUse(READ, 'Read', { file_path: 'src/export/index.ts' }),
    toolUse(GREP, 'Grep', { pattern: 'legacyExport', path: 'src/export' }),
    toolUse(GLOB, 'Glob', { pattern: 'src/export/**/*.ts' }),
    toolUse(CHECK, 'Bash', { command: 'npm run check' }),
  ]),
  toolResult(
    READ,
    [
      ' 1  import { buildManifest } from "./manifest"',
      ' 2  import { legacyExport } from "./legacy"',
      '44  export { legacyExport }',
    ].join('\n'),
  ),
  toolResult(
    GREP,
    'src/export/index.ts:44: export { legacyExport }\nsrc/export/legacy.ts:31: --legacy-export',
  ),
  toolResult(GLOB, EXPORT_FILES),
  toolResult(CHECK, 'check passed\n0 errors'),
  assistant([text(MINIMAP_AGREED)]),
  user(MINIMAP_PLAN_REQUEST),
  assistant([text(MINIMAP_PLAN)]),
  user('Confirm the plan does not touch the release script.'),
  assistant([
    text(
      [
        'Confirmed: every step stays inside `src/export`, and the release script is untouched.',
        '',
        'The plan is ready for review; no edits were made in this turn.',
      ].join('\n'),
    ),
    toolUse(PLAN, 'Read', { file_path: 'docs/patch-plan.md' }),
  ]),
  toolResult(PLAN, 'read docs/patch-plan.md'),
  assistant([
    text(
      'The plan stays local to the exporter and keeps the CLI surface unchanged.',
    ),
  ]),
  result({ costUsd: 0.061, turns: 3, durationMs: 17_400 }),
]

export const minimapCombinedScenario: MockScenario = {
  id: 'minimap-combined',
  group: 'components',
  kind: 'session',
  title: 'Minimap combined treatments',
  blurb:
    'All three minimap treatments on the real rail: one 1px tick per rendered assistant line, a dotted container around a four-call bulk tool group at the 7px inset, and a 1px real-track gap after every 2px status edge. Three turns of multi-line prose, three clickable ASSISTANT half-turn headers that start expanded and collapse from the whole row, and the full session shell stays local. No session API, no model call.',
  meta: sessionMeta({
    id: 'mock-minimap-combined',
    title: 'Combined minimap treatments',
    costUsd: 0.061,
    status: 'active',
    minutesAgo: 2,
  }),
  showCrew: false,
  openToolGroups: true,
  views: [
    {
      id: 'combined',
      label: 'all treatments',
      hint: 'ticks · dotted four-call container · 1px edge gap · group open · real minimap',
      events: combinedEvents,
      status: 'active',
      requesting: false,
    },
  ],
  notes: [
    'assistant text ticks',
    '4-call dotted container',
    '1px real-track edge gap',
    '3 turns · multi-line prose',
    'clickable ASSISTANT headers',
    'collapse hides the whole half-turn body',
    'group opens on entry',
    'real minimap · real transcript',
    'scroll · hover preview · legend',
    'no API · no storage',
  ],
}
