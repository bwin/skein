// One tool row per state, and the MCP name specimen.
import { buildModel, type ReplayModel, type ToolEntry } from '../../model'
import type { ContentBlock, ReplayEvent } from '../../types'
import { eventBuilders, toolUse } from '../events'
import { EXPORT_MAP_BASE64 } from '../images'
import { EXPORT_INDEX } from '../shared'

const { assistant, toolResult } = eventBuilders('sbx-tools')

export interface ToolSpecimen {
  model: ReplayModel
  entry: ToolEntry
}

/** A single call; `result` is null while it still runs. */
function toolSpecimen(
  state: string,
  name: string,
  input: Record<string, unknown>,
  result: { content: string | ContentBlock[]; isError?: boolean } | null,
): ToolSpecimen {
  const id = `toolu_sbx_row_${state}`
  const events: ReplayEvent[] = [
    assistant([toolUse(id, name, input)]),
    ...(result ? [toolResult(id, result.content, { isError: result.isError })] : []),
  ]
  const model = buildModel(events)
  const entry = model.entries.find(
    (item): item is ToolEntry => item.kind === 'tool',
  )
  if (!entry) throw new Error('Fixture tool row was not built')
  return { model, entry }
}

const LONG_OUTPUT = Array.from({ length: 18 }, (_, index) => {
  const line = index + 1
  return `${String(line).padStart(2, ' ')}  coordinator: step ${line} passed`
}).join('\n')

export const SB_TOOL_SUCCESS = toolSpecimen(
  'success',
  'Read',
  { file_path: 'src/export/index.ts' },
  { content: EXPORT_INDEX },
)
export const SB_TOOL_RUNNING = toolSpecimen(
  'running',
  'Bash',
  { command: 'node scripts/release.mjs --dry-run' },
  null,
)
export const SB_TOOL_ERROR = toolSpecimen(
  'error',
  'Bash',
  { command: 'npm run build' },
  {
    content: [
      'src/storybook/Storybook.tsx:214:17 - error TS2322',
      '  Type "string" is not assignable to type "never".',
      '',
      'Found 1 error.',
    ].join('\n'),
    isError: true,
  },
)
export const SB_TOOL_LONG = toolSpecimen(
  'long',
  'Bash',
  {
    command:
      'npm --workspace @skein/app run check -- --reporter=verbose --coverage --coverage-reporter=text-summary --test-name-pattern="export|legacy|manifest" --log-level=debug --output-file=artifacts/check-report.json',
  },
  { content: LONG_OUTPUT },
)
export const SB_TOOL_IMAGES = toolSpecimen(
  'images',
  'Read',
  { file_path: 'docs/preview.png' },
  {
    content: [
      {
        type: 'image',
        source: {
          type: 'base64',
          media_type: 'image/png',
          data: EXPORT_MAP_BASE64,
        },
      },
    ],
  },
)

/** Raw MCP names for the pretty tool-group specimen. */
export const SB_MCP_BATCH_NAME =
  'mcp__f0e1d2c3-0000-4000-8000-000000000001__batch'
export const SB_MCP_DOCS_NAME = 'mcp__skein-docs__search'

const MCP_BATCH_ONE = 'toolu_sbx_mcp_batch_one'
const MCP_BATCH_TWO = 'toolu_sbx_mcp_batch_two'
const MCP_DOCS_SEARCH = 'toolu_sbx_mcp_docs_search'

/**
 * One assistant run with three MCP calls, two of them from a UUID-named server.
 * The raw names are the identity; Transcript renders `f0e1d2c3-…:batch` and
 * `skein-docs:search` in the group head while the ToolRows keep the raw names.
 */
export const SB_MCP_GROUP_MODEL: ReplayModel = buildModel([
  assistant([
    toolUse(MCP_BATCH_ONE, SB_MCP_BATCH_NAME, { operation: 'create' }),
    toolUse(MCP_DOCS_SEARCH, SB_MCP_DOCS_NAME, { query: 'mount' }),
    toolUse(MCP_BATCH_TWO, SB_MCP_BATCH_NAME, { operation: 'create' }),
  ]),
  toolResult(MCP_BATCH_ONE, 'batched item 1'),
  toolResult(MCP_DOCS_SEARCH, '12 matches in the local docs cache'),
  toolResult(MCP_BATCH_TWO, 'batched item 2'),
])
