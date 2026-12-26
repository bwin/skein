// Short streams for one behaviour each: the first turn, a compaction and the
// two minimap specimens.
import { buildModel, type ReplayModel } from '../../model'
import type { ReplayEvent } from '../../types'
import { eventBuilders, text, toolUse } from '../events'
import {
  COMPACTION_MANUAL,
  COMPACTION_RELOAD_REPLY,
  COMPACTION_RELOAD_REQUEST,
  COMPACTION_REPLY,
  COMPACTION_REQUEST,
  EDGE_TURN_COUNT,
  EXPORT_FILES,
  EXPORT_INDEX,
  FIRST_TURN_PROMPT,
  FIRST_TURN_REPLY,
  LEGACY_MATCHES,
  MINIMAP_AGREED,
  MINIMAP_MAPPED,
  MINIMAP_PLAN,
  MINIMAP_PLAN_REQUEST,
  edgeTurnEvents,
} from '../shared'
import { MODEL } from '../workspace'

const { user, assistant, toolResult, compactBoundary } = eventBuilders('sbx-turns')

/**
 * The first accepted draft turn: the prompt that starts a session and the
 * reply that can keep streaming after the 960ms lift lands.
 */
export const SB_FIRST_TURN_EVENTS: ReplayEvent[] = [
  user(FIRST_TURN_PROMPT),
  assistant([text(FIRST_TURN_REPLY)], { model: MODEL }),
]

/** A real durable boundary after a manual `/compact`, with later turns. */
export const SB_COMPACTION_EVENTS: ReplayEvent[] = [
  user(COMPACTION_REQUEST),
  assistant(
    [
      text(
        'I’ll map the entry point, then follow each re-export before touching the release script. The CLI table is the first authority.',
      ),
    ],
    { model: MODEL, usage: { input_tokens: 174_000, output_tokens: 1_100 } },
  ),
  user('/compact'),
  compactBoundary(COMPACTION_MANUAL),
  assistant([text(COMPACTION_REPLY)], {
    model: MODEL,
    usage: { input_tokens: 24_100, output_tokens: 620 },
  }),
  user(COMPACTION_RELOAD_REQUEST),
  assistant([text(COMPACTION_RELOAD_REPLY)], {
    model: MODEL,
    usage: { input_tokens: 26_000, output_tokens: 700 },
  }),
]

export const SB_COMPACTION_MODEL: ReplayModel = buildModel(SB_COMPACTION_EVENTS)

const READ_ID = 'toolu_sbx_mm_read'
const GREP_ID = 'toolu_sbx_mm_grep'
const GLOB_ID = 'toolu_sbx_mm_glob'
const CHECK_ID = 'toolu_sbx_mm_check'
const PLAN_ID = 'toolu_sbx_mm_plan'

/**
 * Minimap combined specimen: multi-line assistant prose with inline bold/code
 * (several rects merge to one tick per line), a four-call bulk tool group for
 * the dotted container, standalone bands for the edge gap and a second turn.
 */
export const SB_MINIMAP_COMBINED_MODEL: ReplayModel = buildModel([
  user('Audit the exporter for dead branches and keep the report short.'),
  assistant([text(MINIMAP_MAPPED)]),
  assistant([
    toolUse(READ_ID, 'Read', { file_path: 'src/export/index.ts' }),
    toolUse(GREP_ID, 'Grep', { pattern: 'legacyExport', path: 'src/export' }),
    toolUse(GLOB_ID, 'Glob', { pattern: 'src/export/**/*.ts' }),
    toolUse(CHECK_ID, 'Bash', { command: 'npm run check' }),
  ]),
  toolResult(READ_ID, EXPORT_INDEX),
  toolResult(GREP_ID, LEGACY_MATCHES),
  toolResult(GLOB_ID, EXPORT_FILES),
  toolResult(CHECK_ID, 'check passed\n0 errors'),
  assistant([text(MINIMAP_AGREED)]),
  user(MINIMAP_PLAN_REQUEST),
  assistant([
    text(MINIMAP_PLAN),
    toolUse(PLAN_ID, 'Read', { file_path: 'docs/patch-plan.md' }),
  ]),
  toolResult(PLAN_ID, 'read docs/patch-plan.md'),
  assistant([
    text(
      [
        'The plan stays local to the exporter and keeps the CLI surface unchanged.',
        '',
        'I left the release script alone because the dry run is the only caller that still exercises the old branch.',
      ].join('\n'),
    ),
  ]),
])

/**
 * Dense full-turn edge fixture: the first label sits at the top and the final
 * user block reaches the content bottom.
 */
export const SB_EDGE_TURN_COUNT = EDGE_TURN_COUNT
export const SB_EDGE_TURN_MODEL: ReplayModel = buildModel(edgeTurnEvents('sbx-edge'))
