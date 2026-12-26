// Test support for the server tests: the temp environment, a project folder
// with transcripts, a fake request and response for the HTTP handler, a
// recorder in place of the session process, and waits for a process to end.
// It loads no module that reads the environment when it is loaded, so a test
// may import it before it sets CLAUDE_PROJECTS_DIR.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { LiveSession } from './live-session.mjs'
import { once } from './stub-cli.mjs'
import { tempRoot } from './temp-root.mjs'

/** The first bytes of a PNG file and a few more. */
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])

/**
 * A temp folder for one test file, with the CLI pointed at a missing binary
 * and the context-window cache at a file in it. The caller moves the
 * attachment store itself, with SKEIN_ATTACHMENTS_DIR, before a server opens it.
 * @param {string} prefix
 */
export function serverEnv(prefix) {
  const root = tempRoot(prefix)
  process.env.CLAUDE_BIN = path.join(root, 'no-such-claude.exe')
  process.env.SKEIN_CONTEXT_WINDOWS_FILE = path.join(root, 'context-windows.json')
  return root
}

/**
 * A new folder in `parent` with a workspace and one project folder, and the
 * registry options for it. Refuses while the attachment store is the user's.
 * @param {string} parent
 */
export function tempProject(parent) {
  assert.ok(process.env.SKEIN_ATTACHMENTS_DIR, 'set SKEIN_ATTACHMENTS_DIR before a test project')
  const root = fs.mkdtempSync(path.join(parent, 'project-'))
  const cwd = path.join(root, 'workspace')
  const projects = path.join(root, 'projects')
  const project = path.join(projects, 'p')
  fs.mkdirSync(cwd, { recursive: true })
  fs.mkdirSync(project, { recursive: true })
  const registryOptions = { claudeBin: path.join(root, 'no-such-claude.exe'), projectsDir: projects, defaultCwd: cwd }
  return { root, cwd, projects, project, registryOptions }
}

/**
 * Write a transcript in the CLI's format: one line per entry, in order.
 * @param {{ cwd: string, project: string }} dir
 * @param {string} sessionId
 * @param {Array<[string, object, object?]>} entries `[type, message, extra]`
 */
export function writeTranscript(dir, sessionId, entries) {
  const lines = entries.map(([type, message, extra = {}], n) =>
    JSON.stringify({
      parentUuid: null,
      isSidechain: false,
      cwd: dir.cwd,
      sessionId,
      type,
      uuid: `00000000-0000-4000-8000-${String(n + 1).padStart(12, '0')}`,
      timestamp: '2026-11-21T09:00:20.000Z',
      message,
      ...extra,
    }))
  fs.writeFileSync(path.join(dir.project, `${sessionId}.jsonl`), lines.join('\n') + '\n')
}

/**
 * A prompt sent in `permissionMode` and its answer by `claude-opus-disk`.
 * @param {string} permissionMode
 * @returns {Array<[string, object, object?]>}
 */
export const helloTranscript = (permissionMode) => [
  ['user', { role: 'user', content: 'hello' }, { permissionMode }],
  ['assistant', { role: 'assistant', model: 'claude-opus-disk', content: [{ type: 'text', text: 'hi' }] }],
]

/**
 * A request from the page as the HTTP handler sees it, with a JSON body.
 * @param {string} method @param {string} url @param {unknown} [body] @param {object} [headers]
 */
export function fakeRequest(method, url, body, headers = {}) {
  const req = /** @type {any} */ (Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]))
  req.method = method
  req.url = url
  req.headers = { host: '127.0.0.1:4173', 'content-type': 'application/json', ...headers }
  req.socket = { encrypted: false, remoteAddress: '127.0.0.1' }
  return req
}

/** A response that keeps what was written; `body()` parses it as JSON. */
export function fakeResponse() {
  /** @type {Buffer[]} */
  const chunks = []
  return {
    statusCode: 0,
    headersSent: false,
    writableEnded: false,
    destroyed: false,
    writeHead(/** @type {number} */ code) {
      this.statusCode = code
      this.headersSent = true
    },
    write(/** @type {any} */ chunk) {
      chunks.push(Buffer.from(chunk))
      return true
    },
    end(/** @type {any} */ chunk) {
      if (chunk) chunks.push(Buffer.from(chunk))
      this.writableEnded = true
    },
    body() {
      const text = Buffer.concat(chunks).toString('utf8')
      return text ? JSON.parse(text) : null
    },
  }
}

/**
 * One request through a transport: `{ status, body }`.
 * @param {{ handler: (req: any, res: any) => Promise<unknown> }} transport
 * @param {any} method from a table of cases in some tests @param {string} url @param {unknown} [body]
 */
export async function call(transport, method, url, body) {
  const res = fakeResponse()
  await transport.handler(fakeRequest(method, url, body), res)
  return { status: res.statusCode, body: res.body() }
}

/** The value after `name` in a CLI argument list. @param {string[]} args @param {string} name */
export const argOf = (args, name) => args[args.indexOf(name) + 1]

/** Stop a live session and wait for its process to exit. @param {LiveSession} live */
export async function stopped(live) {
  const gone = once(live, 'exit')
  live.stop()
  await gone
}

/**
 * Replace the session process for the rest of the test: a start is recorded
 * and the session is "starting" at once; `send` is called in place of the
 * real one. Returns the start options, in order.
 * @param {import('node:test').TestContext} t
 * @param {(this: LiveSession, text: string, blocks?: any[]) => void} [send]
 */
export function replaceProcess(t, send = () => {}) {
  /** @type {any[]} */
  const starts = []
  t.mock.method(LiveSession.prototype, 'start', /** @this {LiveSession} */ function start(/** @type {any} */ options) {
    starts.push(options)
    this.state = { ...this.state, status: 'starting', cwd: options.cwd }
    this.emit('state', this.snapshot())
  })
  t.mock.method(LiveSession.prototype, 'send', send)
  t.mock.method(LiveSession.prototype, 'dispose', () => {})
  return starts
}

/** Does a process with this id run? @param {number} pid */
export function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Is the process gone within `limit` ms? Polls every 50 ms. @param {number} pid */
export async function exited(pid, limit = 5000) {
  const end = Date.now() + limit
  while (alive(pid)) {
    if (Date.now() > end) return false
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return true
}
