import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const { formatToolName } = await loadTs(new URL('./tool-names.ts', import.meta.url))

test('a readable server keeps its full name, at eight characters and longer', () => {
  assert.deepEqual(formatToolName('mcp__seedbank__list_seeds'), {
    server: 'seedbank',
    tool: 'list_seeds',
    display: 'seedbank:list_seeds',
    raw: 'mcp__seedbank__list_seeds',
  })
  assert.deepEqual(formatToolName('mcp__seedbank_archive__store_seed'), {
    server: 'seedbank_archive',
    tool: 'store_seed',
    display: 'seedbank_archive:store_seed',
    raw: 'mcp__seedbank_archive__store_seed',
  })
})

test('UUID server shortens to eight characters and an ellipsis', () => {
  assert.deepEqual(
    formatToolName('mcp__f0e1d2c3-0000-4000-8000-000000000001__batch'),
    {
      server: 'f0e1d2c3-…',
      tool: 'batch',
      display: 'f0e1d2c3-…:batch',
      raw: 'mcp__f0e1d2c3-0000-4000-8000-000000000001__batch',
    },
  )
})

test('non-MCP names are unchanged', () => {
  assert.deepEqual(formatToolName('Bash'), {
    server: null,
    tool: 'Bash',
    display: 'Bash',
    raw: 'Bash',
  })
})

test('the first split keeps __ inside the tool part', () => {
  assert.deepEqual(formatToolName('mcp__server__tool__part'), {
    server: 'server',
    tool: 'tool__part',
    display: 'server:tool__part',
    raw: 'mcp__server__tool__part',
  })
})

test('malformed mcp names are unchanged', () => {
  assert.deepEqual(formatToolName('mcp__only'), {
    server: null,
    tool: 'mcp__only',
    display: 'mcp__only',
    raw: 'mcp__only',
  })
  // An empty server or an empty tool.
  for (const raw of ['mcp____tool', 'mcp__server__']) {
    assert.deepEqual(formatToolName(raw), { server: null, tool: raw, display: raw, raw }, raw)
  }
})
