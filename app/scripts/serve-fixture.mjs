// Serve the app against the committed disk-session fixture, with no real CLI.
//
//   node scripts/serve-fixture.mjs [--port <n>]
//
// What it does:
//  - copies fixtures/projects/ to a temporary folder (the committed files are
//    never touched) and points the server at the copy via CLAUDE_PROJECTS_DIR;
//  - replaces the Claude CLI with a stub (CLAUDE_BIN) that starts no model
//    process and logs every invocation;
//  - redirects the OS temp dir of the server to the temporary folder, so the
//    model catalog and MCP temp configs never touch the real one;
//  - keeps uploaded files in the temporary folder too (SKEIN_ATTACHMENTS_DIR);
//  - serves the app from the current source tree through the Vite dev server,
//    so uncommitted edits show without a build.
//
// Also exports startFixtureServer() for capture scripts and UI tests.
import { spawn, spawnSync, fork } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { STUB_VERSION } from './fixture-stub/version.mjs'

const scriptsDir = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.resolve(scriptsDir, '..')
const fixtureSource = path.resolve(appDir, '..', 'fixtures', 'projects')
const CWD_TOKEN = '{{FIXTURE_CWD}}'
/** The workspace whose .mcp.json names two inert servers (no session of its own). */
const MCP_PROJECT = 'harbor'

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))

/** The consent project as it exists in the temporary copy. */
function mcpProjectIn(workspaces) {
  const cwd = path.join(workspaces, MCP_PROJECT)
  const mcpFile = path.join(cwd, '.mcp.json')
  return { name: MCP_PROJECT, cwd, mcpFile, servers: Object.keys(readJson(mcpFile).mcpServers) }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => resolve(port))
    })
  })
}

/** Copy the fixture and fill the workspace token with the temp copy's path. */
function copyFixture(tempDir) {
  const dest = path.join(tempDir, 'fixture')
  fs.cpSync(fixtureSource, dest, { recursive: true })
  const workspaces = path.join(dest, 'workspaces')
  const replacement = JSON.stringify(workspaces + path.sep).slice(1, -1)
  const visit = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) visit(full)
      else if (entry.name.endsWith('.jsonl')) {
        const text = fs.readFileSync(full, 'utf8')
        if (text.includes(CWD_TOKEN)) {
          fs.writeFileSync(full, text.split(`${CWD_TOKEN}/`).join(replacement))
        }
        // The index orders by mtime, so make it the session's last event time
        // instead of the copy time. This keeps the list stable between runs.
        const stamps = text.match(/"timestamp":"[^"]+"/g)
        const last = stamps ? Date.parse(stamps[stamps.length - 1].slice(13, -1)) : NaN
        if (Number.isFinite(last)) fs.utimesSync(full, new Date(last), new Date(last))
      }
    }
  }
  visit(path.join(dest, 'claude'))
  return { projectsDir: path.join(dest, 'claude'), workspaces }
}

/** A real executable the server can spawn without a shell. */
function buildStubBin(tempDir, logPath) {
  const binDir = path.join(tempDir, 'bin')
  fs.mkdirSync(binDir, { recursive: true })
  const stub = path.join(scriptsDir, 'fixture-stub', 'stub.mjs')

  if (process.platform !== 'win32') {
    const file = path.join(binDir, 'claude')
    fs.writeFileSync(
      file,
      `#!/bin/sh\nSKEIN_FIXTURE_STUB_LOG='${logPath}' exec '${process.execPath}' '${stub}' "$@"\n`,
      { mode: 0o755 },
    )
    return file
  }

  // Node cannot spawn a .cmd without a shell (EINVAL), so compile a launcher.
  const windir = process.env.WINDIR || 'C:\\Windows'
  const csc = ['Framework64', 'Framework']
    .map((dir) => path.join(windir, 'Microsoft.NET', dir, 'v4.0.30319', 'csc.exe'))
    .find((candidate) => fs.existsSync(candidate))
  if (!csc) throw new Error('csc.exe (.NET Framework 4) not found; cannot build the CLI stub launcher.')
  const source = fs
    .readFileSync(path.join(scriptsDir, 'fixture-stub', 'Launcher.cs'), 'utf8')
    .replace('@NODE@', process.execPath)
    .replace('@STUB@', stub)
    .replace('@LOG@', logPath)
  const sourceFile = path.join(binDir, 'Launcher.cs')
  fs.writeFileSync(sourceFile, source)
  const out = path.join(binDir, 'claude.exe')
  const result = spawnSync(csc, ['/nologo', '/target:exe', `/out:${out}`, sourceFile], {
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.status !== 0) {
    throw new Error(`Building the stub launcher failed:\n${result.stdout}${result.stderr}`)
  }
  return out
}

function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code === 'EPERM'
  }
}

function killTree(pid) {
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    })
  } else {
    try {
      process.kill(pid, 'SIGKILL')
    } catch {
      // already gone
    }
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function loggedPids(logPath) {
  try {
    return fs
      .readFileSync(logPath, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line).pid)
      .filter((pid) => Number.isInteger(pid))
  } catch {
    return []
  }
}

/**
 * `mcpProject` is the workspace with a project `.mcp.json`, in the temporary
 * copy: `cwd` is its absolute path (type it into the draft's folder field),
 * `mcpFile` the absolute path of its `.mcp.json` (a test may rewrite this copy
 * to change the file between two sends; the committed fixture stays as it is),
 * `servers` the server names that file had at start. No session lives there.
 *
 * @param {{ port?: number }} [options]
 * @returns {Promise<{ url: string, tempDir: string, stubLogPath: string,
 *   sessions: {id: string, label: string}[],
 *   mcpProject: { name: string, cwd: string, mcpFile: string, servers: string[] },
 *   stop: () => Promise<void> }>}
 */
export async function startFixtureServer({ port } = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skein-fixture-'))
  const tmp = path.join(tempDir, 'tmp')
  fs.mkdirSync(tmp)
  const stubLogPath = path.join(tempDir, 'stub.log')
  fs.writeFileSync(stubLogPath, '')

  let child = null
  let stopped = false

  const stop = async () => {
    if (stopped) return
    stopped = true
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve))
      try {
        child.send({ type: 'stop' })
      } catch {
        // IPC already closed
      }
      const timeout = sleep(8000).then(() => 'timeout')
      if ((await Promise.race([exited, timeout])) === 'timeout') killTree(child.pid)
      await exited
    }
    // Stubs exit when their stdin closes; wait for every logged one, then force.
    const pids = [...new Set(loggedPids(stubLogPath))]
    for (let i = 0; i < 40 && pids.some(alive); i += 1) await sleep(100)
    for (const pid of pids) if (alive(pid)) killTree(pid)
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true })
        break
      } catch {
        await sleep(200)
      }
    }
  }

  try {
    const { projectsDir, workspaces } = copyFixture(tempDir)
    const claudeBin = buildStubBin(tempDir, stubLogPath)
    const contextFile = path.join(tempDir, 'context-windows.json')
    // Seed the context-window cache for the stub version so the context ring
    // renders. This is the one case where loading a session runs `--version`.
    fs.writeFileSync(
      contextFile,
      JSON.stringify({ [STUB_VERSION]: { 'claude-sonnet-5-5': 200000 } }),
    )
    const listenPort = port ?? (await freePort())
    const serverLog = fs.openSync(path.join(tempDir, 'server.log'), 'a')

    child = fork(path.join(scriptsDir, 'fixture-stub', 'server-child.mjs'), [], {
      cwd: appDir,
      windowsHide: true,
      stdio: ['ignore', serverLog, serverLog, 'ipc'],
      env: {
        ...process.env,
        CLAUDE_BIN: claudeBin,
        CLAUDE_PROJECTS_DIR: projectsDir,
        SKEIN_CONTEXT_WINDOWS_FILE: contextFile,
        SKEIN_ATTACHMENTS_DIR: path.join(tempDir, 'attachments'),
        TEMP: tmp,
        TMP: tmp,
        TMPDIR: tmp,
        PORT: String(listenPort),
        FIXTURE_DEFAULT_CWD: path.join(workspaces, 'orchard'),
        FIXTURE_VITE_CACHE: path.join(tempDir, 'vite-cache'),
      },
    })

    const url = await new Promise((resolve, reject) => {
      child.once('message', (message) => {
        if (message?.type === 'ready') resolve(message.url)
        else reject(new Error(message?.message ?? 'fixture server failed to start'))
      })
      child.once('exit', (code) => reject(new Error(`fixture server exited early (code ${code})`)))
    })

    const manifest = readJson(path.join(fixtureSource, 'manifest.json'))
    const sessions = manifest.sessions.map(({ id, label }) => ({ id, label }))
    return { url, tempDir, stubLogPath, sessions, mcpProject: mcpProjectIn(workspaces), stop }
  } catch (error) {
    const log = (() => {
      try {
        return fs.readFileSync(path.join(tempDir, 'server.log'), 'utf8').slice(-2000)
      } catch {
        return ''
      }
    })()
    await stop()
    if (log) error.message += `\n--- server log ---\n${log}`
    throw error
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  let port
  const flagIndex = process.argv.indexOf('--port')
  if (flagIndex >= 0) {
    port = Number(process.argv[flagIndex + 1])
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
      console.error('Usage: node scripts/serve-fixture.mjs [--port <n>]')
      process.exit(2)
    }
  }
  startFixtureServer({ port })
    .then((fixture) => {
      console.log(`app url:   ${fixture.url}`)
      console.log(`temp dir:  ${fixture.tempDir}`)
      console.log(`stub log:  ${fixture.stubLogPath}`)
      console.log(`mcp cwd:   ${fixture.mcpProject.cwd}  (${fixture.mcpProject.servers.join(', ')})`)
      for (const session of fixture.sessions) {
        console.log(`session:   ${session.id}  ${session.label}`)
      }
      let shuttingDown = false
      const shutdown = (signal) => {
        if (shuttingDown) return
        shuttingDown = true
        console.log(`${signal}: stopping`)
        fixture.stop().then(() => process.exit(0), (error) => {
          console.error(error)
          process.exit(1)
        })
      }
      process.on('SIGINT', () => shutdown('SIGINT'))
      process.on('SIGTERM', () => shutdown('SIGTERM'))
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    })
}
