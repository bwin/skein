// Content that a storybook specimen and a mock scenario both show. Only text
// that is the same in both lives here; near-copies stay with their owner.
import type { CompactionMetadata } from '../model'
import type { ReplayEvent, TaskUsage } from '../types'
import { eventBuilders, text } from './events'

/* The exporter audit ------------------------------------------------------- */

export const SWEEP_DESCRIPTION = 'Sweep exporter for dead branches'

export const SWEEP_PROMPT =
  'Read src/export/index.ts and follow its imports. List every branch that cannot be reached from the CLI entry point. Report file:line for each candidate and do not edit anything.'

export const SWEEP_START =
  'Starting at the CLI command table, then walking each export path.'

export const EXPORT_INDEX = [
  ' 1  import { buildManifest } from "./manifest"',
  ' 2  import { legacyExport } from "./legacy"',
  ' 3  import { previewExport } from "./preview"',
  ' 4',
  ' 5  export function runExport(kind: string, input: string) {',
  ' 6    if (kind === "preview") return previewExport(input)',
  ' 7    return buildManifest(input)',
  ' 8  }',
  ' 9',
  '10  export { legacyExport }',
].join('\n')

export const LEGACY_MATCHES = [
  'src/export/index.ts:44: export { legacyExport }',
  'src/export/legacy.ts:12: export function legacyExport(value: string) {',
  'src/export/legacy.ts:31: if (process.argv.includes("--legacy-export")) {',
].join('\n')

export const SWEEP_SUMMARY = [
  '## Dead branches',
  '',
  '- `src/export/legacy.ts` is reachable only through `--legacy-export`; the flag is not registered in the CLI command table.',
  '- `src/export/preview.ts` imports `renderManifest` but never calls it.',
  '- `src/export/index.ts:44` still re-exports `legacyExport`, which keeps the legacy module in the graph.',
  '',
  '`npm run check` passes. No files were changed.',
].join('\n')

export const SWEEP_FINDINGS = [
  'I found three dead paths in the exporter.',
  '',
  '- `legacy.ts` is only behind an unregistered flag.',
  '- `preview.ts` has an unused manifest import.',
  '- the legacy re-export in `index.ts:44` keeps the file in the graph.',
]

/** Task usage at the first progress event, the second one and the end. */
export const SWEEP_USAGE: Record<'read' | 'grep' | 'done', TaskUsage> = {
  read: { total_tokens: 18_420, tool_uses: 1, duration_ms: 4_200 },
  grep: { total_tokens: 26_980, tool_uses: 2, duration_ms: 9_100 },
  done: { total_tokens: 34_120, tool_uses: 3, duration_ms: 13_400 },
}

/* Docs build and release script, in parallel ------------------------------- */

export const PAIR_REQUEST =
  'Check the docs build and the release script in parallel. I only need findings; do not change anything.'

export const DOCS_PROMPT =
  'Check the docs build end to end. Report warnings and broken links only; do not edit content.'

export const RELEASE_PROMPT =
  'Trace scripts/release.mjs. List every step that touches the filesystem and flag anything that writes outside dist.'

export const DOCS_SUMMARY = [
  '## Docs build',
  '',
  '`npm run docs` builds cleanly in 3.2s. The only warning is a missing `base` for the GitHub Pages target.',
  '',
  'No broken links in the sampled navigation tree. No files changed.',
].join('\n')

/* First turn --------------------------------------------------------------- */

export const FIRST_TURN_PROMPT =
  'Tighten the watering schedule, then check it for June.'

export const FIRST_TURN_REPLY =
  'Rows 1 to 6 are now watered before sunrise and rows 7 to 12 after sunset, so in June no row runs dry or is watered twice.'

/* Compaction --------------------------------------------------------------- */

export const COMPACTION_MANUAL: CompactionMetadata = {
  trigger: 'manual',
  preTokens: 182_400,
  postTokens: 24_100,
  cumulativeDroppedTokens: 158_300,
  durationMs: 9_400,
  precomputed: false,
}

export const COMPACTION_AUTO: CompactionMetadata = {
  trigger: 'auto',
  preTokens: 191_200,
  postTokens: 26_800,
  cumulativeDroppedTokens: 164_400,
  durationMs: 11_200,
  precomputed: true,
}

export const COMPACTION_REQUEST =
  'Walk the exporter entry points and keep the full transcript visible while you work. Report every dead branch and do not edit anything.'

export const COMPACTION_REPLY =
  'Context compacted. The full transcript stays visible; later turns continue from the preserved summary.'

export const COMPACTION_RELOAD_REQUEST =
  'After the reload, confirm the seam and map fold are still present.'

export const COMPACTION_RELOAD_REPLY =
  'The seam comes back from the session file, so the transcript and map fold survive a reload without a live strip.'

/* Minimap ------------------------------------------------------------------ */

export const MINIMAP_MAPPED = [
  'I mapped the **exporter entry points** before changing anything.',
  '',
  'The `runExport` table is the only registered path, the legacy flag is absent, and the preview import is unused in the current tree.',
  '',
  '- `src/export/index.ts:44` still re-exports `legacyExport`;',
  '- `src/export/preview.ts` imports `renderManifest` without calling it;',
  '- the CLI never registers `--legacy-export`.',
  '',
  'I will confirm the same picture from four separate checks.',
].join('\n')

export const MINIMAP_AGREED = [
  'All four checks agree: the runtime path is reachable and the branch behind the flag is not.',
  '',
  'No files changed. The next turn can turn that into a small, reviewable plan.',
].join('\n')

export const MINIMAP_PLAN_REQUEST = 'Turn the findings into a three-step cleanup plan.'

export const MINIMAP_PLAN = [
  'Here is the smallest safe order of work:',
  '',
  '1. remove the `legacyExport` re-export;',
  '2. drop the unused preview import;',
  '3. leave the flag unregistered until the command table owns it.',
].join('\n')

export const EXPORT_FILES = [
  'src/export/index.ts',
  'src/export/legacy.ts',
  'src/export/manifest.ts',
  'src/export/preview.ts',
].join('\n')

export const EDGE_TURN_COUNT = 132

/**
 * 132 user prompts, with an assistant reply on turn 1 and every tenth turn
 * after it. The minimap counts user turns, not half-turn blocks, and assistant
 * blocks share their turn number.
 */
export function edgeTurnEvents(scope: string): ReplayEvent[] {
  const { user, assistant } = eventBuilders(scope)
  const events: ReplayEvent[] = []
  for (let turn = 1; turn <= EDGE_TURN_COUNT; turn += 1) {
    events.push(
      user(`Turn ${turn} of ${EDGE_TURN_COUNT}: audit exporter shard ${turn}.`),
    )
    if (turn === 1 || turn % 10 === 0) {
      events.push(
        assistant([
          text(`Turn ${turn} checked; no reachable branch in shard ${turn}.`),
        ]),
      )
    }
  }
  return events
}
