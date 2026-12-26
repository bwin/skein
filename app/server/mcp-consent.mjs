// Project MCP consent: read-only inspection of <cwd>/.mcp.json and the launch
// plan for the checked subset.
//
// `claude -p` does not show the interactive project-MCP trust prompt, so the app
// is the gate. This module never starts a server: it parses the file, returns a
// sanitized description for the consent sheet, and materializes the approved
// definitions into a private temp config passed with
// `--strict-mcp-config --mcp-config <file>`.
//
// Secret values in env, headers and arguments are never returned to the client
// and never logged; mcp-redact.mjs does the redaction. The caller passes the raw
// definitions through by path only.
import { createHash, randomUUID } from 'node:crypto'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { LiveError } from './live-error.mjs'
import { redactLaunch, SECRET_WORD_RE, valueLooksSecret } from './mcp-redact.mjs'

const SERVER_TYPES = new Set(['stdio', 'http', 'sse', 'ws'])
const PROJECT_FILE = '.mcp.json'

// A selected MCP server name is data from .mcp.json; the temp config key must
// be the exact name. This is used for every shape check in the file.
function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

/**
 * Parse project JSON. Windows PowerShell and many editors write a UTF-8 BOM;
 * it is ignored for parsing only. The revision hash stays over the raw bytes.
 */
function parseProjectJson(raw) {
  const bytes = Buffer.isBuffer(raw) ? raw : Buffer.from(raw)
  const start =
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
      ? 3
      : 0
  return JSON.parse(bytes.toString('utf8', start))
}

function projectKeyFor(resolvedCwd) {
  // Windows paths are case-insensitive; a stable key must not fork on casing.
  const canonical =
    process.platform === 'win32' ? resolvedCwd.toLowerCase() : resolvedCwd
  return sha256(canonical).slice(0, 32)
}

function resolveProjectCwd(cwd) {
  if (typeof cwd !== 'string' || !cwd.trim()) {
    throw new LiveError('A working directory is required.', 400)
  }
  const resolved = path.resolve(cwd.trim())
  let stat = null
  try {
    stat = statSync(resolved)
  } catch {
    throw new LiveError(`Working directory does not exist: ${resolved}`, 400)
  }
  if (!stat.isDirectory()) {
    throw new LiveError(`Working directory is not a folder: ${resolved}`, 400)
  }
  return resolved
}

/**
 * Read `<cwd>/.mcp.json` only. The project itself may be a symlink/junction, so
 * resolve both paths and refuse a file whose real target leaves the project.
 * Returns `{ raw }`, `{ missing: true }` or `{ error }`; never throws for I/O.
 */
function readProjectRaw(resolvedCwd) {
  const filePath = path.join(resolvedCwd, PROJECT_FILE)
  let realCwd
  try {
    realCwd = realpathSync(resolvedCwd)
  } catch (error) {
    return {
      error: `Could not resolve the working directory: ${
        error && error.code ? error.code : 'unknown error'
      }`,
    }
  }

  let realFile
  try {
    realFile = realpathSync(filePath)
  } catch (error) {
    if (error && error.code === 'ENOENT') return { missing: true }
    return {
      error: `Could not read ${PROJECT_FILE}: ${
        error && error.code ? error.code : 'unknown error'
      }`,
    }
  }

  const relative = path.relative(realCwd, realFile)
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    return {
      error: `${PROJECT_FILE} resolves outside the working directory.`,
    }
  }

  try {
    return { raw: readFileSync(realFile) }
  } catch (error) {
    return {
      error: `Could not read ${PROJECT_FILE}: ${
        error && error.code ? error.code : 'unknown error'
      }`,
    }
  }
}

function serverType(definition) {
  if (!isPlainObject(definition)) return 'unknown'
  const declared =
    typeof definition.type === 'string' ? definition.type.toLowerCase() : ''
  if (SERVER_TYPES.has(declared)) return declared
  if (typeof definition.command === 'string' && definition.command.trim()) {
    return 'stdio'
  }
  if (typeof definition.url === 'string' && definition.url.trim()) {
    return /^wss?:\/\//i.test(definition.url) ? 'ws' : 'http'
  }
  // `type` may be a known alias the CLI understands but this sheet does not.
  return 'unknown'
}

function riskFor(type, envKeys, headerKeys, masked) {
  const count = (list, word) =>
    `${list.length} ${word}${list.length === 1 ? '' : 's'}`

  if (type === 'stdio') {
    const parts = ['runs a local command as you']
    if (envKeys.length > 0) parts.push(count(envKeys, 'env key'))
    if (masked) parts.push('secret args masked')
    return parts.join(' · ')
  }
  if (type === 'http' || type === 'sse' || type === 'ws') {
    const parts = ['remote']
    if (headerKeys.length > 0) parts.push(`sends ${count(headerKeys, 'header')}`)
    else parts.push('no headers')
    if (masked) parts.push('credentials masked')
    return parts.join(' · ')
  }
  return 'unrecognised server definition · will not start'
}

function sanitizeServer(name, definition) {
  const type = serverType(definition)
  const record = isPlainObject(definition) ? definition : {}
  const env = isPlainObject(record.env) ? record.env : {}
  const headers = isPlainObject(record.headers) ? record.headers : {}
  const envKeys = Object.keys(env).sort()
  const headerKeys = Object.keys(headers).sort()
  const rawArgs = Array.isArray(record.args)
    ? record.args.map((value) =>
        typeof value === 'string' ? value : String(value ?? ''),
      )
    : []
  const rawCommand =
    typeof record.command === 'string' ? record.command.trim() : ''
  const rawUrl = typeof record.url === 'string' ? record.url.trim() : ''
  const { command, args, url, masked } = redactLaunch(rawCommand, rawArgs, rawUrl)

  const hasSecret =
    masked ||
    envKeys.some(
      (key) => SECRET_WORD_RE.test(key) || valueLooksSecret(env[key]),
    ) ||
    headerKeys.some(
      (key) => SECRET_WORD_RE.test(key) || valueLooksSecret(headers[key]),
    )

  const server = {
    name: String(name),
    type,
    hasSecret,
    risk: riskFor(type, envKeys, headerKeys, masked),
  }
  if (command) server.command = command
  if (args.length > 0) server.argsDisplay = args.join(' ')
  if (url) server.url = url
  if (envKeys.length > 0) server.envKeys = envKeys
  if (headerKeys.length > 0) server.headerKeys = headerKeys
  return server
}

/**
 * Read and describe `<cwd>/.mcp.json`. Read-only. Returns sanitized servers and
 * a hash of the raw bytes; `error` is set for invalid JSON or read failures.
 */
export function inspectMcpConsent(cwd) {
  const resolvedCwd = resolveProjectCwd(cwd)
  const filePath = path.join(resolvedCwd, PROJECT_FILE)
  const inspection = {
    cwd: resolvedCwd,
    projectKey: projectKeyFor(resolvedCwd),
    filePath,
    hash: null,
    servers: [],
    error: null,
  }

  const read = readProjectRaw(resolvedCwd)
  if (read.missing) return inspection
  if (read.error) return { ...inspection, error: read.error }

  const raw = read.raw
  inspection.hash = sha256(raw)

  let parsed
  try {
    parsed = parseProjectJson(raw)
  } catch {
    return {
      ...inspection,
      error: `Invalid JSON in ${PROJECT_FILE}. No servers can be loaded.`,
    }
  }
  if (!isPlainObject(parsed)) {
    return {
      ...inspection,
      error: `${PROJECT_FILE} must contain a JSON object.`,
    }
  }
  if (parsed.mcpServers === undefined || parsed.mcpServers === null) {
    return inspection
  }
  if (!isPlainObject(parsed.mcpServers)) {
    return {
      ...inspection,
      error: `${PROJECT_FILE} "mcpServers" must be an object.`,
    }
  }

  inspection.servers = Object.entries(parsed.mcpServers).map(([name, def]) =>
    sanitizeServer(name, def),
  )
  return inspection
}

export class McpConsentError extends LiveError {
  constructor(message, statusCode, code, consent) {
    super(message, statusCode)
    this.name = 'McpConsentError'
    this.code = code
    this.consent = consent
  }
}

function consentRequired(inspection) {
  return new McpConsentError(
    'Project MCP consent is required before starting or resuming this session.',
    428,
    'mcp_consent_required',
    inspection,
  )
}

function consentChanged(inspection) {
  return new McpConsentError(
    '.mcp.json changed since it was reviewed. Review the current servers before starting.',
    409,
    'mcp_consent_changed',
    inspection,
  )
}

function normalizeConsent(consent) {
  if (!isPlainObject(consent)) {
    throw new LiveError('mcpConsent must be an object with hash and servers.', 400)
  }
  if (
    consent.hash !== null &&
    typeof consent.hash !== 'string'
  ) {
    throw new LiveError('mcpConsent.hash must be a string or null.', 400)
  }
  if (!Array.isArray(consent.servers)) {
    throw new LiveError('mcpConsent.servers must be an array of names.', 400)
  }
  const names = []
  for (const value of consent.servers) {
    if (typeof value !== 'string' || !value) {
      throw new LiveError('mcpConsent.servers must be an array of names.', 400)
    }
    if (!names.includes(value)) names.push(value)
  }
  return { hash: consent.hash, servers: names }
}

// One cleanup hook for every temp config this process creates. Per-run cleanup
// is owned by the registry; this only covers an abrupt process exit.
const tempDirs = new Set()
let exitHookInstalled = false

function installExitHook() {
  if (exitHookInstalled) return
  exitHookInstalled = true
  process.once('exit', () => {
    for (const dir of tempDirs) {
      try {
        rmSync(dir, { recursive: true, force: true })
      } catch {
        // Best effort during process teardown.
      }
    }
    tempDirs.clear()
  })
}

/**
 * Write the approved raw definitions to a private temp config. The returned
 * cleanup is idempotent and synchronous. Nothing here is logged.
 */
function writeTempConfig(definitions) {
  const root = path.join(os.tmpdir(), 'skein-mcp')
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const dir = mkdtempSync(path.join(root, `run-${randomUUID().slice(0, 8)}-`))
  const file = path.join(dir, 'config.json')
  writeFileSync(
    file,
    `${JSON.stringify({ mcpServers: definitions }, null, 2)}\n`,
    { mode: 0o600 },
  )
  try {
    chmodSync(file, 0o600)
    chmodSync(dir, 0o700)
  } catch {
    // Windows applies only part of the POSIX mode bits; the user profile ACL
    // still scopes the file.
  }

  tempDirs.add(dir)
  installExitHook()

  let cleaned = false
  const cleanup = () => {
    if (cleaned) return
    cleaned = true
    tempDirs.delete(dir)
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // A later exit hook or OS temp cleanup will get it.
    }
  }
  return { file, cleanup }
}

/**
 * Resolve the launch plan for one create/attach.
 *
 * Returns `{ inspection, args, cleanup, selected }`. With no project file or an
 * empty `mcpServers` object no consent is needed and no flags are added. With
 * zero selected servers the launch carries only `--strict-mcp-config`, which
 * also skips user/local config-file servers for this session.
 */
export function resolveMcpLaunchPlan(cwd, consent = null) {
  const inspection = inspectMcpConsent(cwd)
  const required = inspection.servers.length > 0 || Boolean(inspection.error)
  if (!required) {
    return {
      inspection,
      args: [],
      cleanup: () => {},
      selected: [],
    }
  }

  if (consent === null || consent === undefined) {
    throw consentRequired(inspection)
  }

  const requested = normalizeConsent(consent)
  if (requested.hash !== inspection.hash) {
    throw consentChanged(inspection)
  }

  const byName = new Map(inspection.servers.map((server) => [server.name, server]))
  for (const name of requested.servers) {
    if (!byName.has(name)) {
      throw new LiveError(
        `Selected MCP server is not defined in ${PROJECT_FILE}: ${name}`,
        400,
      )
    }
  }

  const selected = inspection.servers
    .filter((server) => requested.servers.includes(server.name))
    .map((server) => server.name)

  if (selected.length === 0) {
    return {
      inspection,
      args: ['--strict-mcp-config'],
      cleanup: () => {},
      selected,
    }
  }

  // Re-read the raw definitions for the config file. The inspection stripped
  // values; the launch file must carry them. Verify the bytes still hash to the
  // reviewed revision so a mid-flight edit cannot swap in different definitions.
  const reread = readProjectRaw(inspection.cwd)
  if (
    reread.missing ||
    reread.error ||
    sha256(reread.raw) !== inspection.hash
  ) {
    throw consentChanged(inspectMcpConsent(cwd))
  }
  const raw = parseProjectJson(reread.raw)
  const definitions = Object.create(null)
  for (const name of selected) definitions[name] = raw.mcpServers[name]

  const temp = writeTempConfig(definitions)
  return {
    inspection,
    args: ['--strict-mcp-config', '--mcp-config', temp.file],
    cleanup: temp.cleanup,
    selected,
  }
}

export { PROJECT_FILE }
