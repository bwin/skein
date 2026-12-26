// One classification of tool calls and one `mcp__` normaliser.
//
// The minimap (`classifyTool`) and the transcript's tool summary
// (`isCommandTool`) read this module; it holds the minimap's rules, the
// richest list. Two places still recognise tool names on their own and do not
// go through it: `formatToolInput` in `format.ts` and `isAgentTool` in
// `model/build-messages.ts`. The lists differ in places; the differences are
// named below, not hidden.
//
// The raw tool name stays the identity everywhere (grouping, counts, tooltips).
// The names below are for classification only; see `tool-names.ts` for the
// readable form of an `mcp__server__tool` name.

export type ToolKind = 'shell' | 'file' | 'search' | 'agent' | 'web' | 'other'

const MCP_PREFIX_RE = /^mcp__.*?__/

/**
 * Lower-case, `mcp__<server>__` removed, letters and digits only:
 * `mcp__srv__Bash` and `PowerShell` become `bash` and `powershell`.
 * The prefix match is non-greedy, so `mcp__srv__a__b` keeps `a__b` as `ab`.
 */
export function normalizeToolName(name: string): string {
  return name
    .toLowerCase()
    .replace(MCP_PREFIX_RE, '')
    .replace(/[^a-z0-9]/g, '')
}

const SHELL_NAMES = new Set([
  'bash',
  'shell',
  'powershell',
  'pwsh',
  'cmd',
  'command',
  'terminal',
  'exec',
  'execute',
  'process',
])

const FILE_NAMES = new Set([
  'read',
  'readfile',
  'write',
  'writefile',
  'edit',
  'multiedit',
  'multieditfile',
  'strreplaceeditor',
  'notebookread',
  'notebookedit',
  'createfile',
  'deletefile',
  'remove',
  'move',
  'copy',
  'ls',
  'list',
  'patch',
  'applypatch',
])

const SEARCH_NAMES = new Set(['grep', 'glob', 'search', 'find', 'ripgrep', 'rg'])
const AGENT_NAMES = new Set(['task', 'agent', 'subagent', 'spawn', 'spawnagent'])
const WEB_NAMES = new Set([
  'webfetch',
  'websearch',
  'fetch',
  'browser',
  'http',
  'url',
  'web',
])

/**
 * Names whose `command` input is shown as the call's command line. The
 * transcript's list: it has no `process`, so a `Process` tool is classified
 * `shell` but shows no command text.
 */
const COMMAND_NAMES = new Set([
  'bash',
  'powershell',
  'pwsh',
  'shell',
  'cmd',
  'command',
  'terminal',
  'exec',
  'execute',
])

/** The kind of a tool call by its raw name; `other` when nothing matches. */
export function classifyTool(name: string): ToolKind {
  const normalized = normalizeToolName(name)
  if (SHELL_NAMES.has(normalized)) return 'shell'
  if (FILE_NAMES.has(normalized)) return 'file'
  if (SEARCH_NAMES.has(normalized)) return 'search'
  if (AGENT_NAMES.has(normalized)) return 'agent'
  if (WEB_NAMES.has(normalized)) return 'web'

  if (/(bash|powershell|pwsh|shell|terminal|command)/.test(normalized)) {
    return 'shell'
  }
  if (/(grep|glob|search|ripgrep)/.test(normalized)) return 'search'
  if (/(webfetch|websearch|browser)/.test(normalized)) return 'web'
  if (/(agent|subagent)/.test(normalized)) return 'agent'
  if (/(read|write|edit|notebook|file|patch)/.test(normalized)) return 'file'
  return 'other'
}

/** True when the call's `command` or `script` input is its command line. */
export function isCommandTool(name: string): boolean {
  return COMMAND_NAMES.has(normalizeToolName(name))
}
