// A page that is gone has no timers. A unit test that runs store code in plain
// Node ends those of its page here, so that they do not fire in the next test
// or keep the process alive. Timers count from the import of this file on.
const started = new Set()
const start = globalThis.setTimeout

globalThis.setTimeout = (...args) => {
  const timer = start(...args)
  started.add(timer)
  return timer
}

export function endPageTimers() {
  for (const timer of started) globalThis.clearTimeout(timer)
  started.clear()
}
