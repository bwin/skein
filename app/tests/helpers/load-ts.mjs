// Load TypeScript/TSX modules in a plain `node --test` file (Node 22 cannot import .ts).
//
//   const mod = await loadTs(new URL('./status.ts', import.meta.url))
//   const [a, b] = await loadTs([new URL('./a.ts', import.meta.url), new URL('./b.ts', import.meta.url)])
//
// Pass one URL/path to get that module's exports, or an array to get an array of exports.
// Modules loaded in ONE call share a module graph: if b.ts imports a.ts, `a` and b's
// import are the same instance and share state. Separate calls get separate graphs
// (fresh state), which is what you want between tests.
//
// Uses a throwaway Vite server in middleware mode: no port, no watcher, no websocket,
// no config file (so the app's session-API plugins never load). The server is closed
// before loadTs returns, so nothing keeps `node --test` alive. Consequence: a module
// must finish its imports while loading; a dynamic import() fired later will fail.
// CSS and image imports resolve through Vite (CSS to an empty module, images to a URL).
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const APP_DIR = fileURLToPath(new URL('../..', import.meta.url))

function toPath(target) {
  return target instanceof URL ? fileURLToPath(target) : String(target)
}

/**
 * The Vite server loadTs runs modules through. The caller closes it.
 * scripts/coverage/unit.mjs uses it to make the same transform again.
 */
export function createTsServer() {
  return createServer({
    configFile: false,
    root: APP_DIR,
    appType: 'custom',
    logLevel: 'silent',
    clearScreen: false,
    plugins: [],
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    esbuild: { jsx: 'automatic' },
  })
}

export async function loadTs(target) {
  const many = Array.isArray(target)
  const server = await createTsServer()
  try {
    const out = []
    for (const t of many ? target : [target]) {
      out.push(await server.ssrLoadModule(toPath(t)))
    }
    return many ? out : out[0]
  } finally {
    await server.close()
  }
}
