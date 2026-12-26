// Same-origin guard shared by every loopback API route.
//
// The API can spawn Claude with an arbitrary cwd, so it must only accept
// requests that came from the app's own page. This module deliberately has no
// HTTP-response code: callers catch LiveError and turn it into JSON.
import { LiveError } from './live-error.mjs'

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** Host without its port; keeps bracketed IPv6 literals intact. */
export function hostnameOf(hostHeader) {
  const host = String(hostHeader ?? '').trim().toLowerCase()
  if (!host) return ''
  if (host.startsWith('[')) {
    const end = host.indexOf(']')
    return end === -1 ? host : host.slice(0, end + 1)
  }
  return host.split(':')[0]
}

/**
 * Reject anything a browser could send from another origin, and reject
 * non-loopback Host headers so DNS rebinding cannot reach the API.
 */
export function assertLocalRequest(req) {
  const hostname = hostnameOf(req.headers.host)
  if (!LOOPBACK_HOSTS.has(hostname)) {
    throw new LiveError('Skein accepts loopback requests only.', 403)
  }

  const site = String(req.headers['sec-fetch-site'] ?? '').toLowerCase()
  if (site && site !== 'same-origin' && site !== 'none') {
    throw new LiveError('Cross-site request rejected.', 403)
  }

  const origin = req.headers.origin
  if (origin !== undefined) {
    const scheme = req.socket.encrypted ? 'https' : 'http'
    let actual = null
    let expected = null
    try {
      actual = new URL(origin).origin
      expected = new URL(`${scheme}://${req.headers.host}`).origin
    } catch {
      // "null" and malformed origins land here.
    }
    if (actual === null || actual !== expected) {
      throw new LiveError('Cross-origin request rejected.', 403)
    }
  }
}
