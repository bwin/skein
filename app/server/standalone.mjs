// Standalone HTTP server for Skein.
//
// Serves the built app (app/dist) plus the same /api/sessions transport the
// Vite dev server mounts. Used by `npm run serve` for browser testing and by
// the Electron main process, which calls createSkeinServer() directly.
//
// Loopback only by design: there is no authentication.
import { createReadStream, promises as fs } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { createModelsHttp } from './models-http.mjs'
import { sendJson } from './http-json.mjs'
import { MODELS_API, SESSIONS_API } from '../shared/routes.mjs'

const HOST = '127.0.0.1'
const DEFAULT_PORT = 4173
const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url))
const APP_ROOT = fileURLToPath(new URL('..', import.meta.url))

const MIME_TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.map', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.avif', 'image/avif'],
  ['.ico', 'image/x-icon'],
  ['.woff', 'font/woff'],
  ['.woff2', 'font/woff2'],
  ['.ttf', 'font/ttf'],
  ['.otf', 'font/otf'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.wasm', 'application/wasm'],
])

function mimeType(file) {
  return MIME_TYPES.get(path.extname(file).toLowerCase()) ?? 'application/octet-stream'
}

function resolvePort(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_PORT
  const port = Number(value)
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid port: ${value}. Use an integer from 0 to 65535.`)
  }
  return port
}

async function statFile(file) {
  try {
    const stat = await fs.stat(file)
    return stat.isFile() ? stat : null
  } catch {
    return null
  }
}

function sendFile(req, res, file, stat) {
  const headers = {
    'Content-Type': mimeType(file),
    'Content-Length': stat.size,
    'Cache-Control':
      path.extname(file).toLowerCase() === '.html'
        ? 'no-store'
        : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  }
  res.writeHead(200, headers)
  if ((req.method ?? 'GET').toUpperCase() === 'HEAD') {
    res.end()
    return
  }

  const stream = createReadStream(file)
  stream.on('error', (error) => {
    console.error('[skein] static read failed', error)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end('Could not read file.')
    } else {
      res.destroy()
    }
  })
  stream.pipe(res)
}

/**
 * Start the Skein app server on loopback.
 *
 * @param {{ port?: number|string, staticDir?: string, defaultCwd?: string }} options
 * @returns {Promise<{ url: string, port: number, close: () => Promise<void> }>}
 */
export async function createSkeinServer(options = {}) {
  const staticDir = path.resolve(options.staticDir || path.join(APP_ROOT, 'dist'))
  const port = resolvePort(options.port)
  const defaultCwd = path.resolve(options.defaultCwd || REPO_ROOT)

  const indexPath = path.join(staticDir, 'index.html')
  const indexStat = await statFile(indexPath)
  if (!indexStat) {
    throw new Error(
      `The built app is missing: ${indexPath}. Run "npm run build" first.`,
    )
  }

  const registry = new SessionRegistry({ defaultCwd })
  const transport = createSessionsHttp(registry)
  const models = createModelsHttp({ cwd: defaultCwd })

  const server = http.createServer(async (req, res) => {
    let pathname
    try {
      pathname = decodeURIComponent(
        new URL(req.url ?? '/', 'http://skein.local').pathname,
      )
    } catch {
      sendJson(res, 400, { error: 'Invalid URL.' })
      return
    }

    if (pathname === SESSIONS_API || pathname.startsWith(`${SESSIONS_API}/`)) {
      await transport.handler(req, res)
      return
    }

    if (pathname === MODELS_API || pathname.startsWith(`${MODELS_API}/`)) {
      await models.handler(req, res)
      return
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: `Unknown API endpoint: ${pathname}` })
      return
    }

    const method = (req.method ?? 'GET').toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, {
        'Content-Type': 'text/plain; charset=utf-8',
        Allow: 'GET, HEAD',
      })
      res.end('Use GET or HEAD.')
      return
    }

    if (pathname.includes('\0')) {
      sendJson(res, 400, { error: 'Invalid path.' })
      return
    }

    // Resolve inside staticDir only. The relative check also catches encoded
    // traversal and Windows backslashes after decoding.
    let file = path.resolve(staticDir, `.${pathname}`)
    const relative = path.relative(staticDir, file)
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      sendJson(res, 403, { error: 'Forbidden.' })
      return
    }

    let stat = await statFile(file)
    if (stat) {
      sendFile(req, res, file, stat)
      return
    }

    // A directory (or a path ending in /) serves its index.html.
    let asDirectory = null
    try {
      const dirStat = await fs.stat(file)
      if (dirStat.isDirectory()) asDirectory = path.join(file, 'index.html')
    } catch {
      // Not a directory; fall through to the SPA fallback.
    }
    if (asDirectory) {
      stat = await statFile(asDirectory)
      if (stat) {
        sendFile(req, res, asDirectory, stat)
        return
      }
    }

    // SPA fallback: any other GET is the app shell.
    sendFile(req, res, indexPath, indexStat)
  })

  try {
    await new Promise((resolve, reject) => {
      const onError = (error) => {
        server.removeListener('listening', onListening)
        reject(
          error && error.code === 'EADDRINUSE'
            ? Object.assign(new Error(`Port ${port} is already in use on ${HOST}.`), {
                code: error.code,
              })
            : error,
        )
      }
      const onListening = () => {
        server.removeListener('error', onError)
        resolve()
      }
      server.once('error', onError)
      server.once('listening', onListening)
      server.listen({ host: HOST, port })
    })
  } catch (error) {
    transport.close()
    throw error
  }

  const address = server.address()
  const actualPort = typeof address === 'object' && address ? address.port : port
  const url = `http://${HOST}:${actualPort}/`

  let closing = null
  function close() {
    if (closing) return closing
    transport.close()
    closing = new Promise((resolve) => {
      server.close(() => resolve())
      server.closeIdleConnections?.()
      server.closeAllConnections?.()
    })
    return closing
  }

  return { url, port: actualPort, close }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  const port = process.env.SKEIN_PORT ?? process.env.PORT ?? DEFAULT_PORT
  createSkeinServer({
    port,
    staticDir: path.join(APP_ROOT, 'dist'),
    defaultCwd: REPO_ROOT,
  })
    .then((skein) => {
      console.log(`[skein] serving ${skein.url} (dist: ${path.join(APP_ROOT, 'dist')})`)
      let shuttingDown = false
      const shutdown = (signal) => {
        if (shuttingDown) {
          process.exit(1)
          return
        }
        shuttingDown = true
        console.log(`[skein] ${signal}: shutting down`)
        void skein
          .close()
          .then(() => process.exit(0))
          .catch((error) => {
            console.error('[skein] shutdown failed', error)
            process.exit(1)
          })
      }
      process.on('SIGINT', () => shutdown('SIGINT'))
      process.on('SIGTERM', () => shutdown('SIGTERM'))
    })
    .catch((error) => {
      console.error('[skein] failed to start:', error instanceof Error ? error.message : error)
      process.exit(1)
    })
}
