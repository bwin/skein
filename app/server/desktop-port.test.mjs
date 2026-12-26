import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { createSkeinServer } from './standalone.mjs'
import { DESKTOP_PORT, startDesktopServer } from '../electron/server-port.mjs'

const dir = mkdtempSync(path.join(os.tmpdir(), 'skein-port-'))
// The servers below must not open the user's uploaded files. Removed with `dir`.
process.env.SKEIN_ATTACHMENTS_DIR = path.join(dir, 'attachments')
writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>t</title>')

function occupy(port = 0) {
  return new Promise((resolve, reject) => {
    const s = net.createServer()
    s.once('error', reject)
    s.listen({ host: '127.0.0.1', port }, () => resolve(s))
  })
}
const release = (s) => new Promise((r) => s.close(r))
/** A port that was free a moment ago: taken by the system, then given back. */
async function freePort() {
  const s = await occupy()
  const { port } = s.address()
  await release(s)
  return port
}

/**
 * The intervals that `run` starts and leaves running. The server's only one is
 * the transport's keep-alive; the count proves it was stopped.
 * @param {import('node:test').TestContext} t
 * @param {() => Promise<unknown>} run
 */
async function intervalsLeft(t, run) {
  const set = globalThis.setInterval
  const clear = globalThis.clearInterval
  const open = new Set()
  const setMock = t.mock.method(globalThis, 'setInterval', (/** @type {any[]} */ ...args) => {
    const handle = set(.../** @type {[any, number]} */ (args))
    open.add(handle)
    return handle
  })
  const clearMock = t.mock.method(globalThis, 'clearInterval', (/** @type {any} */ handle) => {
    open.delete(handle)
    return clear(handle)
  })
  try {
    await run()
  } finally {
    setMock.mock.restore()
    clearMock.mock.restore()
  }
  return open
}

test('the desktop port is fixed and outside the ports others use', () => {
  assert.ok(Number.isInteger(DESKTOP_PORT))
  assert.ok(DESKTOP_PORT > 1023 && DESKTOP_PORT < 32768)
  assert.ok(![4173, 5173].includes(DESKTOP_PORT))
})

test('a taken port rejects with its code and leaves no interval running', async (t) => {
  const blocker = await occupy()
  const { port } = blocker.address()
  const left = await intervalsLeft(t, () =>
    assert.rejects(
      createSkeinServer({ port, staticDir: dir }),
      (/** @type {any} */ error) => error.code === 'EADDRINUSE' && /already in use/.test(error.message),
    ),
  )
  assert.equal(left.size, 0)
  await release(blocker)
  // The same port works once it is free: nothing of the first attempt holds it.
  /** @type {any} */
  let ok
  const running = await intervalsLeft(t, async () => {
    ok = await createSkeinServer({ port, staticDir: dir })
  })
  t.after(() => ok.close())
  assert.equal(ok.port, port)
  // The count sees the intervals of a server that runs.
  assert.ok(running.size > 0)
})

test('startDesktopServer uses the fixed port when it is free', async () => {
  const port = await freePort()
  const logs = []
  const s = await startDesktopServer({
    create: createSkeinServer,
    options: { staticDir: dir },
    port,
    log: (m) => logs.push(m),
  })
  assert.equal(s.port, port)
  assert.deepEqual(logs, [])
  await s.close()
})

test('startDesktopServer asks for DESKTOP_PORT when no port is given', async () => {
  const asked = []
  const s = await startDesktopServer({
    create: async (/** @type {any} */ o) => {
      asked.push(o.port)
      return { url: '', port: o.port, close: async () => {} }
    },
    options: { staticDir: dir },
    log: () => {},
  })
  assert.deepEqual(asked, [DESKTOP_PORT])
  assert.equal(s.port, DESKTOP_PORT)
})

test('startDesktopServer falls back to a free port and says saved data is not visible', async () => {
  const blocker = await occupy()
  const { port } = blocker.address()
  const logs = []
  const s = await startDesktopServer({
    create: createSkeinServer,
    options: { staticDir: dir },
    port,
    log: (m) => logs.push(m),
  })
  assert.notEqual(s.port, port)
  assert.equal(logs.length, 1)
  assert.match(logs[0], new RegExp(String(port)))
  assert.match(logs[0], /saved data/i)
  await s.close()
  await release(blocker)
})

test('startDesktopServer falls back on EACCES too', async () => {
  const calls = []
  const s = await startDesktopServer({
    create: async (/** @type {any} */ o) => {
      calls.push(o.port)
      if (o.port === 123) throw Object.assign(new Error('x'), { code: 'EACCES' })
      return { url: '', port: 9, close: async () => {} }
    },
    options: {},
    port: 123,
    log: () => {},
  })
  assert.deepEqual(calls, [123, 0])
  assert.equal(s.port, 9)
})

test('any other error still fails', async () => {
  await assert.rejects(
    startDesktopServer({
      create: async () => {
        throw new Error('built app missing')
      },
      options: {},
      port: 1,
      log: () => {},
    }),
    /built app missing/,
  )
})

test.after(() => rmSync(dir, { recursive: true, force: true }))
