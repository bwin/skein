import { defineConfig, normalizePath, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { sessionsPlugin } from './server/sessions-plugin.mjs'

// The replay study imports its captures from `fixtures/`, which sits beside the
// app. The dev server may read them; nothing is copied into the app or the build.
const appDir = fileURLToPath(new URL('.', import.meta.url))
const fixturesDir = fileURLToPath(new URL('../fixtures', import.meta.url))

const appModule = normalizePath(fileURLToPath(new URL('./src/App.tsx', import.meta.url)))

// `main.tsx` imports the app dynamically, so that a fixture page can install its
// network guard and memory storage first. Without a preload the browser learns
// about the app's chunks only once the entry has run, which keeps the window
// empty for about two more frames. Preloading fetches a chunk and does not run
// it, so the guard still comes first.
function preloadApp(): Plugin {
  let base = '/'
  return {
    name: 'skein-preload-app',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, { bundle = {} }) {
        const chunks = Object.values(bundle).filter((item) => item.type === 'chunk')
        const app = chunks.find((chunk) => chunk.facadeModuleId === appModule)
        if (!app) {
          throw new Error(
            `skein-preload-app: no chunk for ${appModule}. main.tsx must load the app ` +
              'with import(); if the module moved, update appModule in vite.config.ts.',
          )
        }
        // The app's chunk and everything it imports statically. The entry is
        // already in the page as a script.
        const files = new Set<string>()
        const add = (file: string) => {
          const chunk = chunks.find((item) => item.fileName === file)
          if (!chunk || chunk.isEntry || files.has(file)) return
          files.add(file)
          chunk.imports.forEach(add)
        }
        add(app.fileName)
        return [...files].map((file) => ({
          tag: 'link',
          attrs: { rel: 'modulepreload', crossorigin: true, href: base + file },
          injectTo: 'head' as const,
        }))
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), sessionsPlugin(), preloadApp()],
  // No static folder: nothing is copied into the build. `public/stt-worklet.js`
  // is imported as a URL (`useDictation.ts`) and emitted as a hashed asset.
  publicDir: false,
  server: {
    port: 5173,
    fs: { allow: [appDir, fixturesDir] },
    // Generated output that is never imported. Watching its thousands of
    // screenshots makes the first request take about 30 s. Vite adds these to
    // its own ignores (node_modules, .git, cache, output).
    watch: { ignored: ['**/.visual-baseline/**', '**/.reports/**'] },
  },
})
