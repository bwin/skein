// Thin Vite dev-server adapter for the multi-session HTTP transport.
//
// The transport itself lives in sessions-http.mjs and is shared with the
// standalone server (npm run serve / Electron). This file only creates the
// registry for the dev server, mounts the handler and closes it with Vite.
import path from 'node:path'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { createModelsHttp } from './models-http.mjs'
import { MODELS_API, SESSIONS_API } from '../shared/routes.mjs'


// One live transport per Vite server object. A second configureServer on the
// same object closes the first, so a stale handler can never serve from a
// cleaned attachment root.
const activeTransports = new WeakMap()

export function sessionsPlugin(options = {}) {
  return {
    name: 'skein-sessions',
    apply: 'serve',

    configureServer(viteServer) {
      const previous = activeTransports.get(viteServer)
      if (previous) previous.close()

      const defaultCwd =
        options.defaultCwd || path.resolve(viteServer.config.root, '..')
      const registry = new SessionRegistry({ ...options, defaultCwd })
      const transport = createSessionsHttp(registry)
      const models = createModelsHttp({ cwd: defaultCwd })
      activeTransports.set(viteServer, transport)

      const closeTransport = () => {
        if (activeTransports.get(viteServer) === transport) {
          activeTransports.delete(viteServer)
        }
        transport.close()
      }
      viteServer.httpServer?.once('close', closeTransport)

      viteServer.middlewares.use(MODELS_API, (req, res) => {
        void models.handler(req, res)
      })

      viteServer.middlewares.use(SESSIONS_API, (req, res, next) => {
        // A layer left over from an earlier transport must fall through to the
        // current one instead of touching its closed store/registry.
        if (transport.isClosed()) {
          if (typeof next === 'function') next()
          return
        }
        void transport.handler(req, res)
      })
    },
  }
}

export default sessionsPlugin
