// Child process of serve-fixture.mjs: the Vite dev server with the Skein
// sessions plugin, serving the app from the current source tree. Its
// environment (CLAUDE_BIN, CLAUDE_PROJECTS_DIR, TEMP, ...) is set by the parent
// before this file loads, so every server module reads the fixture paths at
// import time. Talks to the parent over IPC: sends {type:'ready'|'error'}, stops
// on {type:'stop'}.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer, loadConfigFromFile } from 'vite'
import { sessionsPlugin } from '../../server/sessions-plugin.mjs'

const appDir = fileURLToPath(new URL('../../', import.meta.url))
const { PORT, FIXTURE_DEFAULT_CWD, FIXTURE_VITE_CACHE } = process.env

async function main() {
  // Reuse the real vite.config.ts (aliases, publicDir, react plugin) but swap
  // its sessions plugin for one with a fixture default cwd.
  const loaded = await loadConfigFromFile(
    { command: 'serve', mode: 'development' },
    path.join(appDir, 'vite.config.ts'),
    appDir,
  )
  const config = loaded?.config ?? {}
  const plugins = [config.plugins ?? []]
    .flat(Infinity)
    .filter((plugin) => plugin && plugin.name !== 'skein-sessions')
  plugins.push(sessionsPlugin({ defaultCwd: FIXTURE_DEFAULT_CWD }))

  const vite = await createServer({
    ...config,
    configFile: false,
    root: appDir,
    plugins,
    cacheDir: FIXTURE_VITE_CACHE,
    clearScreen: false,
    logLevel: 'warn',
    server: {
      ...config.server,
      host: '127.0.0.1',
      port: Number(PORT),
      strictPort: true,
      open: false,
    },
  })
  await vite.listen()
  const address = vite.httpServer?.address()
  const port = typeof address === 'object' && address ? address.port : Number(PORT)

  process.on('message', async (message) => {
    if (message?.type !== 'stop') return
    try {
      await vite.close()
    } finally {
      process.exit(0)
    }
  })
  process.send?.({ type: 'ready', url: `http://127.0.0.1:${port}/` })
}

main().catch((error) => {
  process.send?.({ type: 'error', message: error instanceof Error ? error.stack : String(error) })
  process.exit(1)
})
