import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const { classifyTool, isCommandTool, normalizeToolName } = await loadTs(
  new URL('./tool-kinds.ts', import.meta.url),
)

test('the mcp__ prefix and punctuation are removed once', () => {
  assert.equal(normalizeToolName('Bash'), 'bash')
  assert.equal(normalizeToolName('mcp__srv__PowerShell'), 'powershell')
  assert.equal(normalizeToolName('mcp__srv__a__b'), 'ab')
  assert.equal(normalizeToolName('Multi-Edit_File'), 'multieditfile')
  assert.equal(normalizeToolName('mcp__only'), 'mcponly')
})

test('known names classify exactly', () => {
  const cases = {
    Bash: 'shell',
    PowerShell: 'shell',
    process: 'shell',
    Read: 'file',
    MultiEdit: 'file',
    NotebookEdit: 'file',
    Grep: 'search',
    Glob: 'search',
    Task: 'agent',
    Agent: 'agent',
    WebFetch: 'web',
    WebSearch: 'web',
    mcp__srv__Bash: 'shell',
    TodoWrite: 'file',
    update_plan: 'other',
  }
  for (const [name, kind] of Object.entries(cases)) {
    assert.equal(classifyTool(name), kind, name)
  }
})

test('unknown names fall back to the substring rules', () => {
  assert.equal(classifyTool('run_terminal_cmd'), 'shell')
  assert.equal(classifyTool('code_search_v2'), 'search')
  assert.equal(classifyTool('browser_open'), 'web')
  assert.equal(classifyTool('my_subagent_call'), 'agent')
  assert.equal(classifyTool('apply_patch_tool'), 'file')
  assert.equal(classifyTool('weather'), 'other')
})

test('only command tools show a command line', () => {
  assert.equal(isCommandTool('Bash'), true)
  assert.equal(isCommandTool('mcp__srv__PowerShell'), true)
  assert.equal(isCommandTool('Read'), false)
  // Classified shell, but not a command tool: the two lists differ today.
  assert.equal(classifyTool('process'), 'shell')
  assert.equal(isCommandTool('process'), false)
})
