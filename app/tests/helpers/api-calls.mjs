// What the page asked the session API to do: every request under
// /api/sessions that is not a read (GET), in the order it was sent.
//
//   const calls = recordApiCalls(page)   // before the action
//   calls.bodies('/send')                // JSON bodies of the calls ending so
//   calls.named(/\/stop$/)               // names like 'POST /<id>/stop'
//   calls.forget()                       // start counting again
const PREFIX = '/api/sessions'

export function recordApiCalls(page) {
  const log = []
  page.on('request', (request) => {
    const method = request.method()
    const { pathname } = new URL(request.url())
    if (method === 'GET' || !pathname.startsWith(PREFIX)) return
    const json = /json/.test(request.headers()['content-type'] ?? '')
    log.push({ name: `${method} ${pathname.slice(PREFIX.length)}`, body: json ? request.postDataJSON() : null })
  })
  return {
    /** Bodies of the calls whose name ends with `suffix`. */
    bodies: (suffix) => log.flatMap(({ name, body }) => (name.endsWith(suffix) ? [body] : [])),
    /** Names of the calls that match `pattern`. */
    named: (pattern) => log.flatMap(({ name }) => (pattern.test(name) ? [name] : [])),
    forget: () => void log.splice(0, log.length),
  }
}
