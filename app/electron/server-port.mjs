// The desktop app's server port.
//
// The renderer's saved data (localStorage: settings, drafts, waiting prompts)
// belongs to the page origin, and the origin includes the port. This number
// must therefore never change once released: a new value is a new origin and
// every user loses their saved data. It is not 4173 (`npm run serve`), not 5173
// (Vite), below the range where Windows and Linux hand out ports by
// themselves (32768 and up), and not a well-known service port.
export const DESKTOP_PORT = 29417

const TAKEN = new Set(['EADDRINUSE', 'EACCES'])

/**
 * Start the server on the fixed port. If another program holds it (or Windows
 * reserves it), use a free port for this run and say so: that origin has no
 * saved data. Any other error fails as before.
 *
 * @param {{ create: (o: object) => Promise<{ url: string, port: number, close: () => Promise<void> }>,
 *   options?: object, port?: number, log?: (message: string) => void }} args
 */
export async function startDesktopServer({
  create,
  options = {},
  port = DESKTOP_PORT,
  log = console.warn,
}) {
  try {
    return await create({ ...options, port })
  } catch (error) {
    if (!error || !TAKEN.has(error.code)) throw error
    const server = await create({ ...options, port: 0 })
    log(
      `[skein] port ${port} is not available (${error.code}); using port ${server.port} for this run. ` +
        'Saved data (settings, drafts, queued prompts) is not visible in this run and returns on the next start with port ' +
        `${port} free.`,
    )
    return server
  }
}
