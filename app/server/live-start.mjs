// What a message is answered when its process could not be started.
import { once } from 'node:events'
import { LiveError } from './live-error.mjs'

/**
 * Refuse a message to a process that did not start, with the reason. A program
 * that is missing or may not be run gets no process id, and Node reports why on
 * the next tick; until then the session counts as starting.
 * @param {import('./live-session.mjs').LiveSession} live Just started, or running.
 */
export async function refuseFailedStart(live) {
  const child = live.child
  if (live.state.status !== 'starting' || !child || child.pid !== undefined) return
  const [error] = await once(child, 'error')
  throw new LiveError(`Could not start ${live.claudeBin}: ${error.message}`, 409)
}
