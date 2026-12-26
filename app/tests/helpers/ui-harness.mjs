// Shared start-up for the Playwright UI tests: an in-process Vite dev server
// behind a Node HTTP server on an OS-assigned port, plus a Chromium browser.
// Tests call startUiHarness() inside their try block and close() in finally.
import assert from 'node:assert/strict'
import http from 'node:http'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright'
import { attachmentsRoot, defaultAttachmentsRoot } from '../../server/attachment-root.mjs'
import { holdAttachmentsDir } from './attachments-dir.mjs'

export const APP_DIR = fileURLToPath(new URL('../..', import.meta.url))

export function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
}

export function assertChromiumInstalled() {
  const executable = chromium.executablePath()
  if (!existsSync(executable)) {
    throw new Error(
      `Playwright Chromium is missing at ${executable}. ` +
        'Run "npx playwright install chromium" from app/ before npm run test:ui.',
    )
  }
}

/**
 * A test that names no projects folder gets an empty one, so that the session
 * list behind its pages never reads the user's own sessions. The server reads
 * the variable once, when it is loaded, so the folder stays until the test
 * process ends.
 */
function keepOffRealSessions() {
  if (process.env.CLAUDE_PROJECTS_DIR) return
  const folder = mkdtempSync(path.join(os.tmpdir(), 'skein-test-projects-'))
  process.env.CLAUDE_PROJECTS_DIR = folder
  process.once('exit', () => rmSync(folder, { recursive: true, force: true }))
}

async function closeAll({ browser, httpServer, vite, releaseAttachments }) {
  try {
    if (browser) await browser.close()
  } finally {
    try {
      if (httpServer) {
        await new Promise((resolve) => {
          httpServer.close(resolve)
          httpServer.closeAllConnections?.()
        })
      }
    } finally {
      try {
        if (vite) await vite.close()
      } finally {
        releaseAttachments?.()
      }
    }
  }
}

/**
 * Start Vite (middleware mode, file watcher off so no source edit can reach the
 * page under test) and Chromium.
 * Returns { baseUrl, browser, close }. If start-up fails part-way, whatever
 * was already started is closed before the error is rethrown.
 * `label` only names the served surface in the test diagnostic.
 */
export async function startUiHarness(t, label) {
  assertChromiumInstalled()
  const state = {}
  try {
    // The session API behind these pages opens the attachment store.
    state.releaseAttachments = holdAttachmentsDir()
    assert.notEqual(attachmentsRoot(), defaultAttachmentsRoot())
    keepOffRealSessions()
    // Vite treats a config port of 0 as its default 5173. Run it as middleware
    // on a Node server listening on port 0 instead, so the test never reuses a
    // long-lived dev server and always gets an OS-assigned port.
    // The HMR WebSocket shares this server (hmr.server), so Vite opens no
    // WebSocket server on its fixed default port 24678, which concurrent test
    // files would fight over. The injected client still connects, to the page's
    // own port. `watch.ignored: ['**']` makes the file watcher ignore every file, so a
    // source file edited while a test runs never sends an update or reload to the
    // page. (`watch: null` does not work: Vite drops null when merging the config.)
    state.httpServer = http.createServer((request, response) => {
      state.vite.middlewares(request, response, () => {
        response.statusCode = 404
        response.end('Not found')
      })
    })
    state.vite = await createServer({
      root: APP_DIR,
      configFile: path.join(APP_DIR, 'vite.config.ts'),
      appType: 'spa',
      server: { middlewareMode: true, hmr: { server: state.httpServer }, watch: { ignored: ['**'] }, port: 0 },
      logLevel: 'warn',
    })
    await listen(state.httpServer)

    const address = state.httpServer.address()
    assert.notEqual(address.port, 5173, 'test must not reuse the dev-server port')
    const baseUrl = `http://127.0.0.1:${address.port}/`
    t.diagnostic(`${label} served from ${baseUrl}`)

    state.browser = await chromium.launch()
    return { baseUrl, browser: state.browser, close: () => closeAll(state) }
  } catch (error) {
    await closeAll(state).catch(() => {})
    throw error
  }
}
