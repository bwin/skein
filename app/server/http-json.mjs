// JSON over HTTP for the loopback routes: one response helper, one body
// reader, one path normaliser. Streamed responses (SSE) and attachment
// downloads set their own headers in sessions-http.mjs and do not use these.
import { LiveError } from './live-error.mjs'

/** Largest JSON request body the API accepts. */
export const MAX_JSON_BODY_BYTES = 1_000_000

/**
 * Send a JSON body with the headers every API response carries. Does nothing
 * when the response is finished; ends it when the headers already went out.
 * @param {import('node:http').ServerResponse} res
 * @param {number} statusCode
 * @param {unknown} payload
 */
export function sendJson(res, statusCode, payload) {
  if (res.writableEnded || res.destroyed) return
  if (res.headersSent) {
    res.end()
    return
  }
  const body = JSON.stringify(payload)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  res.end(body)
}

/**
 * Read a JSON object body. An empty body and a non-object value give `{}`.
 * @param {import('node:http').IncomingMessage} req
 * @param {{ maxBytes?: number }} [options]
 * @returns {Promise<Record<string, any>>}
 */
export function readJson(req, options = {}) {
  const maxBytes = options.maxBytes ?? MAX_JSON_BODY_BYTES
  const type = String(req.headers['content-type'] ?? '').toLowerCase()
  if (!type.startsWith('application/json')) {
    req.resume()
    return Promise.reject(
      new LiveError('Use Content-Type: application/json.', 415),
    )
  }

  return new Promise((resolve, reject) => {
    let size = 0
    let tooLarge = false
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > maxBytes) {
        // Read on without storing, so that the client gets the answer and not
        // a closed connection.
        tooLarge = true
        chunks.length = 0
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) {
        reject(new LiveError('Request body is too large.', 413))
        return
      }
      const text = Buffer.concat(chunks).toString('utf8').trim()
      if (!text) {
        resolve({})
        return
      }
      try {
        const parsed = JSON.parse(text)
        resolve(
          typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
            ? parsed
            : {},
        )
      } catch {
        reject(new LiveError('Request body is not valid JSON.'))
      }
    })
    req.on('error', reject)
  })
}

/**
 * The route path below an API prefix: the prefix is stripped when present
 * (Vite hands over the stripped URL, the standalone server the full one),
 * trailing slashes go, and the root is `/`. An unparsable URL is `/`.
 * @param {string | undefined} url
 * @param {string} prefix For example `/api/sessions`.
 * @returns {string}
 */
export function normalizeApiPath(url, prefix) {
  let pathname = '/'
  try {
    pathname = new URL(url ?? '/', 'http://skein.local').pathname
  } catch {
    pathname = '/'
  }
  if (pathname === prefix || pathname === `${prefix}/`) return '/'
  if (pathname.startsWith(`${prefix}/`)) {
    pathname = pathname.slice(prefix.length)
  }
  return pathname.replace(/\/+$/, '') || '/'
}
