// The network guard of the fixture pages (storybook and mock gallery).
//
// A fixture page mounts production components, and the app's server starts
// paid Claude runs. So the guard works from an allow-list: a request that is
// not named here does not leave the page, whatever host or path it names.
//
// What passes:
//  - `fetch` and XHR: `data:` and `blob:` URLs, and GET or HEAD for the page's
//    own static assets (`/assets/…` of a build, `/src/assets/…` of the dev
//    server) on the page's origin.
//  - `WebSocket`: Vite's own socket (sub-protocol `vite-hmr` or `vite-ping`) on
//    this machine, and only under the dev server.
//  - `EventSource` and `sendBeacon`: nothing.
// Module, stylesheet, image and font loading is the browser's own and does not
// go through these five channels.
//
// This module imports nothing, so a page can install the guard before any
// store or gallery module is evaluated.

export type GuardedChannel =
  | 'fetch'
  | 'XMLHttpRequest'
  | 'EventSource'
  | 'WebSocket'
  | 'sendBeacon'

export interface BlockedRequest {
  channel: GuardedChannel
  method: string
  url: string
}

const ASSET_PATH = import.meta.env.DEV ? '/src/assets/' : '/assets/'
const VITE_PROTOCOLS = ['vite-hmr', 'vite-ping']
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]']

const blocked: BlockedRequest[] = []
let installed = false

export function networkGuardInstalled(): boolean {
  return installed
}

/** Every request the guard refused on this page; a test asserts it is empty. */
export function blockedRequests(): readonly BlockedRequest[] {
  return blocked
}

function refuse(channel: GuardedChannel, url: string, method = 'GET'): Error {
  blocked.push({ channel, method, url })
  return new Error(`fixture network guard: blocked ${channel} ${method} ${url}`)
}

function parse(url: string): URL | null {
  try {
    return new URL(url, window.location.href)
  } catch {
    return null
  }
}

function staticRead(url: string, method: string): boolean {
  const target = parse(url)
  if (!target) return false
  if (target.protocol === 'data:' || target.protocol === 'blob:') return true
  return (
    target.origin === window.location.origin &&
    target.pathname.startsWith(ASSET_PATH) &&
    /^(get|head)$/i.test(method)
  )
}

function viteSocket(url: string, protocol: unknown): boolean {
  if (!import.meta.env.DEV) return false
  if (typeof protocol !== 'string' || !VITE_PROTOCOLS.includes(protocol)) return false
  const host = parse(url)?.hostname ?? ''
  const here = window.location.hostname
  return host === here || (LOOPBACK.includes(host) && LOOPBACK.includes(here))
}

/** Put `value` in place for good: no later script can restore the original. */
function lock(owner: object, name: string, value: unknown): void {
  Object.defineProperty(owner, name, {
    value,
    configurable: false,
    enumerable: true,
    writable: false,
  })
}

function guardFetch(): void {
  const original = window.fetch.bind(window)
  const guarded: typeof window.fetch = (input, init) => {
    const request = input instanceof Request ? input : null
    const url = request ? request.url : String(input)
    const method = init?.method ?? request?.method ?? 'GET'
    if (!staticRead(url, method)) return Promise.reject(refuse('fetch', url, method))
    return original(input, init)
  }
  lock(window, 'fetch', guarded)
}

function guardXhr(): void {
  const open = new Proxy(XMLHttpRequest.prototype.open, {
    apply: (target, self, args) => {
      const method = String(args[0])
      const url = String(args[1])
      if (!staticRead(url, method)) throw refuse('XMLHttpRequest', url, method)
      return Reflect.apply(target, self, args)
    },
  })
  lock(XMLHttpRequest.prototype, 'open', open)
}

// The constructors are proxied so `EventSource.OPEN` and the other statics stay.
function guardSockets(): void {
  lock(
    window,
    'EventSource',
    new Proxy(window.EventSource, {
      construct: (_target, args) => {
        throw refuse('EventSource', String(args[0]))
      },
    }),
  )
  lock(
    window,
    'WebSocket',
    new Proxy(window.WebSocket, {
      construct: (target, args, newTarget) => {
        const url = String(args[0])
        if (!viteSocket(url, args[1])) throw refuse('WebSocket', url)
        return Reflect.construct(target, args, newTarget)
      },
    }),
  )
}

function guardBeacon(): void {
  lock(Navigator.prototype, 'sendBeacon', (url: string | URL) => {
    throw refuse('sendBeacon', String(url), 'POST')
  })
}

/** Install once per page; a second call does nothing. */
export function installNetworkGuard(): void {
  if (installed || typeof window === 'undefined') return
  guardFetch()
  guardXhr()
  guardSockets()
  guardBeacon()
  installed = true
}
