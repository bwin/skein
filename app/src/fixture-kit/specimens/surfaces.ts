// Single-surface fixtures: the context meter, a project MCP consent request
// and the model catalog.
import type { ContextMeter } from '../../model'
import type { ModelCatalog } from '../../models'
import type { McpConsentRequest } from '../../sessions'
import { minutesAgo } from '../clock'
import { MODEL, PROJECT, REPO, SLUG } from '../workspace'

/** A normal composer context meter: 124k of a 200k window. */
export const SB_CONTEXT: ContextMeter = {
  used: 124_000,
  window: 200_000,
  percent: 62,
  model: MODEL,
}

/** A project .mcp.json inspection with a stdio, a remote and a local server. */
export const SB_MCP_CONSENT: McpConsentRequest = {
  mode: 'create',
  cwd: REPO,
  projectName: PROJECT,
  info: {
    cwd: REPO,
    projectKey: SLUG,
    filePath: `${REPO}\\.mcp.json`,
    hash: 'mcp-sbx-8f3a91',
    servers: [
      {
        name: 'postgres',
        type: 'stdio',
        command: 'npx',
        argsDisplay: '@skein/mcp-postgres --read-only',
        envKeys: ['DATABASE_URL'],
        hasSecret: true,
        risk: 'Runs a local process with access to DATABASE_URL.',
      },
      {
        name: 'skein-docs',
        type: 'http',
        url: 'https://mcp.internal.example/skein/docs',
        headerKeys: ['Authorization'],
        hasSecret: true,
        risk: 'Sends tool calls and prompt text to a remote service.',
      },
      {
        name: 'filesystem',
        type: 'stdio',
        command: 'npx',
        argsDisplay: '@modelcontextprotocol/server-filesystem .',
        hasSecret: false,
        risk: 'Reads and writes files under this project.',
      },
    ],
    error: null,
  },
}

export const SB_CATALOG: ModelCatalog = {
  models: [
    { alias: '', id: '', label: 'CLI default', context: null, kind: 'default' },
    { alias: 'best', id: MODEL, label: 'best', context: null, kind: 'best' },
    { alias: 'opus', id: MODEL, label: 'Opus 4.6', context: null, kind: 'model' },
    {
      alias: 'sonnet',
      id: 'claude-sonnet-4-5',
      label: 'Sonnet 4.5',
      context: null,
      kind: 'model',
    },
    {
      alias: 'haiku',
      id: 'claude-haiku-4-5',
      label: 'Haiku 4.5',
      context: null,
      kind: 'model',
    },
    {
      alias: 'opusplan',
      id: MODEL,
      label: 'opusplan',
      context: null,
      kind: 'plan',
    },
    {
      alias: 'sonnet[1m]',
      id: 'claude-sonnet-4-5',
      label: 'Sonnet 4.5',
      context: '1m',
      kind: 'model',
    },
    {
      alias: 'opus[1m]',
      id: MODEL,
      label: 'Opus 4.6',
      context: '1m',
      kind: 'model',
    },
  ],
  cliVersion: '2.1.0 (storybook cache)',
  cachedAt: new Date(minutesAgo(4)).toISOString(),
  source: 'cache',
  durationMs: 840,
  totalCostUsd: 0,
  partial: false,
  probeErrors: [],
}
