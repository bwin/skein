// Live model catalog probed from the local Claude CLI.
//
// `/model` is a local command: it makes no model turn and reports
// `total_cost_usd: 0`. The alias list is text, so the only stable resolution is
// to spawn one `-p "/model"` per alias and read `system/init.model` plus the
// `Current model: \`Label\`` line. Results are cached under the OS temp dir,
// keyed by the exact `claude --version` output.
//
// No prompt is ever sent. Every child has a timeout and the probes run a few at
// a time, so a wedged process cannot hold an HTTP request forever.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { parseJsonLine, splitLines } from './json-lines.mjs'

export class ModelCatalogError extends Error {
  constructor(message, statusCode = 503) {
    super(message)
    this.name = 'ModelCatalogError'
    this.statusCode = statusCode
  }
}

// Same credential strip as live-session.mjs: never let a probe inherit a
// different account or endpoint. A local command should not bill anyway.
const STRIPPED_ENV = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_MODEL',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
]

const CACHE_DIR_NAME = 'skein-model-catalog'
const VERSION_TIMEOUT_MS = 10000
const PROBE_TIMEOUT_MS = 12000
const PROBE_CONCURRENCY = 4
const VERSION_MEMO_MS = 60000

/** Display order demanded by the app, not the order `/model` prints. */
const CANONICAL_ALIASES = [
  'best',
  'opus',
  'sonnet',
  'haiku',
  'fable',
  'opusplan',
  'sonnet[1m]',
  'opus[1m]',
  'fable[1m]',
]

const ALIAS_RE = /^[a-z][a-z0-9-]*(?:\[1m\])?$/i

let versionMemo = { bin: '', at: 0, version: '' }
let inFlight = null

function cleanError(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
}

function cliEnv() {
  const env = { ...process.env }
  for (const key of STRIPPED_ENV) delete env[key]
  return env
}

/** Spawn one CLI command with a hard timeout and a final residue kill. */
function runClaude(bin, args, options = {}) {
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS
  const cwd = options.cwd
  return new Promise((resolve) => {
    const started = Date.now()
    let settled = false
    let out = ''
    let err = ''
    let child = null
    let timer = null
    let killTimer = null

    const finish = (result) => {
      if (settled) return
      settled = true
      if (timer) clearTimeout(timer)
      if (killTimer) clearTimeout(killTimer)
      resolve({ ...result, ms: Date.now() - started, stdout: out, stderr: err })
    }

    const terminate = () => {
      if (!child) return
      try {
        child.kill()
      } catch {
        // Already gone.
      }
      killTimer = setTimeout(() => {
        try {
          child?.kill('SIGKILL')
        } catch {
          // Already gone.
        }
      }, 500)
      killTimer.unref?.()
    }

    try {
      child = spawn(bin, args, {
        cwd,
        env: cliEnv(),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish({ error: cleanError(error), timedOut: false })
      return
    }

    timer = setTimeout(() => {
      terminate()
      finish({ timedOut: true, error: `timed out after ${timeoutMs} ms` })
    }, timeoutMs)
    timer.unref?.()

    child.stdout?.on('data', (chunk) => {
      out += chunk
      if (out.length > 4_000_000) out = out.slice(-2_000_000)
    })
    child.stderr?.on('data', (chunk) => {
      err += chunk
    })
    child.on('error', (error) => {
      finish({ error: cleanError(error), timedOut: false })
    })
    child.on('close', (code) => {
      finish({ code, timedOut: false })
    })
  })
}

/**
 * A binary that is missing on Windows is usually just the extension-less name,
 * and vice versa on macOS/Linux. Only retry the implicit default, never an
 * explicit CLAUDE_BIN.
 */
async function runVersion(bin, cwd) {
  const first = await runClaude(bin, ['--version'], {
    cwd,
    timeoutMs: VERSION_TIMEOUT_MS,
  })
  if (!first.error || first.timedOut) return first
  if (!/ENOENT|not found/i.test(first.error)) return first
  const fallback = bin.toLowerCase().endsWith('.exe')
    ? bin.slice(0, -4)
    : `${bin}.exe`
  if (!fallback) return first
  return runClaude(fallback, ['--version'], {
    cwd,
    timeoutMs: VERSION_TIMEOUT_MS,
  })
}

async function readVersion(bin, cwd, force) {
  if (
    !force &&
    versionMemo.bin === bin &&
    versionMemo.version &&
    Date.now() - versionMemo.at < VERSION_MEMO_MS
  ) {
    return versionMemo.version
  }
  const result = await runVersion(bin, cwd)
  if (result.timedOut) {
    throw new ModelCatalogError(
      `claude --version timed out after ${VERSION_TIMEOUT_MS} ms.`,
      504,
    )
  }
  if (result.error) {
    throw new ModelCatalogError(`Could not run ${bin} --version: ${result.error}`, 503)
  }
  if (result.code !== 0) {
    throw new ModelCatalogError(
      `claude --version exited with code ${result.code}: ${cleanError(result.stderr) || 'no stderr'}`,
      503,
    )
  }
  const version = splitLines(String(result.stdout ?? '').trim())[0]?.trim()
  if (!version) {
    throw new ModelCatalogError('claude --version returned no version text.', 503)
  }
  versionMemo = { bin, at: Date.now(), version }
  return version
}

/**
 * Memoized `claude --version` text for modules that key a cache by CLI build
 * (the context-window harvest). Shares the catalog's probe and memo, so no
 * extra process is spawned while a catalog read is still warm.
 */
export async function readCliVersion(bin, cwd, force = false) {
  return readVersion(bin, cwd, force)
}

function parseEvents(stdout) {
  const events = []
  for (const line of splitLines(String(stdout ?? ''))) {
    const value = parseJsonLine(line)
    if (value) events.push(value)
  }
  return events
}

function textFromEvent(event) {
  if (event.type === 'result' && typeof event.result === 'string') {
    return event.result
  }
  if (event.type === 'assistant') {
    const content = event.message?.content
    if (!Array.isArray(content)) return ''
    return content
      .filter((block) => block?.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
  }
  return ''
}

function parseProbe(stdout, stderr) {
  const events = parseEvents(stdout)
  const init = events.find(
    (event) => event.type === 'system' && event.subtype === 'init',
  )
  const result = events.find((event) => event.type === 'result')
  const text =
    events.map(textFromEvent).find((value) => value.trim()) ??
    String(result?.result ?? '') ??
    ''
  const labelMatch = text.match(/Current model:\s*`([^`]+)`/i)
  const cost =
    typeof result?.total_cost_usd === 'number' &&
    Number.isFinite(result.total_cost_usd)
      ? result.total_cost_usd
      : null
  return {
    initModel:
      typeof init?.model === 'string' && init.model.trim()
        ? init.model.trim()
        : '',
    label: labelMatch ? labelMatch[1].trim() : '',
    text: String(text),
    cost,
    stderr: String(stderr ?? ''),
  }
}

/** Pull the alias list out of the `/model` usage line. */
export function parseAvailableAliases(text) {
  const source = String(text ?? '')
  const match = source.match(/Available:\s*([^\n]+)/i)
  if (!match) return []
  const tail = match[1].replace(/\.\s*$/, '')
  const aliases = []
  for (const part of tail.split(',')) {
    const alias = part.trim()
    if (!ALIAS_RE.test(alias)) continue
    if (alias === 'default') continue
    if (!aliases.includes(alias)) aliases.push(alias)
  }
  return aliases
}

function kindFor(alias) {
  if (alias === 'best') return 'best'
  if (alias === 'opusplan') return 'plan'
  return 'model'
}

function contextFor(alias) {
  return alias.endsWith('[1m]') ? '1m' : null
}

function safeVersionKey(version) {
  return version
    .replace(/[^a-z0-9._-]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

function cacheFileFor(version) {
  const digest = createHash('sha256').update(version).digest('hex').slice(0, 8)
  const safe = safeVersionKey(version) || 'cli'
  return path.join(os.tmpdir(), CACHE_DIR_NAME, `${safe}-${digest}.json`)
}

function validCatalog(value, version) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  if (value.cliVersion !== version) return null
  if (!Array.isArray(value.models) || value.models.length === 0) return null
  const models = value.models
    .filter(
      (model) =>
        model &&
        typeof model === 'object' &&
        typeof model.alias === 'string' &&
        typeof model.id === 'string' &&
        typeof model.label === 'string' &&
        (model.context === '1m' || model.context === null) &&
        ['default', 'best', 'model', 'plan'].includes(model.kind),
    )
    .map((model) => ({
      alias: model.alias,
      id: model.id,
      label: model.label,
      context: model.context,
      kind: model.kind,
    }))
  if (!models.length) return null
  return {
    ...value,
    models,
    totalCostUsd:
      typeof value.totalCostUsd === 'number' && Number.isFinite(value.totalCostUsd)
        ? value.totalCostUsd
        : 0,
    partial: value.partial === true,
    probeErrors: Array.isArray(value.probeErrors)
      ? value.probeErrors.filter((line) => typeof line === 'string')
      : [],
  }
}

async function readCache(version) {
  try {
    const raw = await fs.readFile(cacheFileFor(version), 'utf8')
    return validCatalog(JSON.parse(raw), version)
  } catch {
    return null
  }
}

async function writeCache(version, payload) {
  const file = cacheFileFor(version)
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`
  try {
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(temp, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    await fs.rename(temp, file)
  } catch {
    try {
      await fs.unlink(temp)
    } catch {
      // Best effort.
    }
  }
}

async function mapPool(items, limit, worker) {
  const results = new Array(items.length)
  let next = 0
  async function pump() {
    for (;;) {
      const index = next
      next += 1
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  }
  const size = Math.min(limit, items.length)
  await Promise.all(Array.from({ length: size }, () => pump()))
  return results
}

function probeArgs(alias) {
  const args = [
    '-p',
    '/model',
    '--output-format',
    'stream-json',
    '--verbose',
    '--no-session-persistence',
  ]
  if (alias) args.push('--model', alias)
  return args
}

/**
 * Probe the CLI and return the ordered catalog. Throws ModelCatalogError only
 * when nothing usable could be read; individual alias failures are reported in
 * `probeErrors` with `partial: true`.
 */
export async function probeModelCatalog(options = {}) {
  const bin = options.claudeBin || process.env.CLAUDE_BIN || 'claude.exe'
  const cwd = options.cwd
  const timeoutMs = options.probeTimeoutMs ?? PROBE_TIMEOUT_MS
  const started = Date.now()

  const version = options.version || (await readVersion(bin, cwd, true))

  const defaultResult = await runClaude(bin, probeArgs(''), {
    cwd,
    timeoutMs,
  })
  const defaultProbe = parseProbe(defaultResult.stdout, defaultResult.stderr)
  const probeErrors = []
  let totalCostUsd = 0
  if (typeof defaultProbe.cost === 'number') {
    totalCostUsd += defaultProbe.cost
  }
  if (defaultResult.timedOut) {
    probeErrors.push(`default: timed out after ${timeoutMs} ms`)
  } else if (defaultResult.error) {
    probeErrors.push(`default: ${defaultResult.error}`)
  } else if (!defaultProbe.initModel) {
    probeErrors.push('default: response had no system/init.model')
  }

  const available = parseAvailableAliases(defaultProbe.text)
  const aliases = available.length
    ? CANONICAL_ALIASES.filter((alias) => available.includes(alias))
    : CANONICAL_ALIASES

  const probes = await mapPool(aliases, PROBE_CONCURRENCY, async (alias) => {
    const result = await runClaude(bin, probeArgs(alias), {
      cwd,
      timeoutMs,
    })
    const parsed = parseProbe(result.stdout, result.stderr)
    const cost = typeof parsed.cost === 'number' ? parsed.cost : null
    if (result.timedOut) {
      return { alias, cost, error: `timed out after ${timeoutMs} ms` }
    }
    if (result.error) {
      return { alias, cost, error: result.error }
    }
    if (!parsed.initModel) {
      const detail = cleanError(parsed.stderr)
      return {
        alias,
        cost,
        error: `no system/init.model${detail ? `: ${detail}` : ''}`,
      }
    }
    return {
      alias,
      cost,
      model: {
        alias,
        id: parsed.initModel,
        label: parsed.label || alias,
        context: contextFor(alias),
        kind: kindFor(alias),
      },
    }
  })

  const models = []
  if (defaultProbe.initModel) {
    models.push({
      alias: '',
      id: defaultProbe.initModel,
      label: defaultProbe.label || 'CLI default',
      context: null,
      kind: 'default',
    })
  }
  for (const probe of probes) {
    if (typeof probe?.cost === 'number') totalCostUsd += probe.cost
    if (probe?.model) models.push(probe.model)
    else if (probe?.error) probeErrors.push(`${probe.alias}: ${probe.error}`)
  }

  if (!models.length) {
    throw new ModelCatalogError(
      `The local CLI (${bin}) did not report any usable models. ${probeErrors.join('; ')}`.trim(),
      502,
    )
  }

  const payload = {
    models,
    cliVersion: version,
    cachedAt: new Date().toISOString(),
    source: 'cli',
    durationMs: Date.now() - started,
    totalCostUsd,
    partial: probeErrors.length > 0,
    probeErrors,
  }

  // A partial probe is not cached: the next request should retry the missing
  // aliases rather than pin a degraded list for this CLI version.
  if (!payload.partial) await writeCache(version, payload)
  return payload
}

/** Cache-aware entry point used by the HTTP route. */
export async function getModelCatalog(options = {}) {
  const started = Date.now()
  const bin = options.claudeBin || process.env.CLAUDE_BIN || 'claude.exe'
  const cwd = options.cwd
  const refresh = options.refresh === true
  const version = await readVersion(bin, cwd, refresh)

  if (!refresh) {
    const cached = await readCache(version)
    if (cached) {
      return {
        ...cached,
        source: 'cache',
        durationMs: Date.now() - started,
      }
    }
  }

  if (inFlight && inFlight.version === version) {
    const payload = await inFlight.promise
    return { ...payload, durationMs: Date.now() - started }
  }

  const promise = probeModelCatalog({
    ...options,
    claudeBin: bin,
    cwd,
    version,
  })
  inFlight = { version, promise }
  try {
    const payload = await promise
    return { ...payload, durationMs: Date.now() - started }
  } finally {
    if (inFlight?.promise === promise) inFlight = null
  }
}
