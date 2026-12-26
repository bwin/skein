// Stopping things: one task, the running turn, the turn with its queue, or the
// whole process.
import { sessionsApi } from '../../shared/routes.mjs'
import { toRecord } from '../model/values'
import { clearCompaction, failCompaction } from './compaction'
import { errorMessage, postJson } from './connection'
import { holdDrain } from './drain'
import { deleteFiles } from './file-removal'
import { withState } from './history'
import { normalizeState, stringValue } from './normalize'
import { dropQueue, keepQueueWaiting, processEnded } from './queue'
import type { SessionsApi, SessionsStore, StopTaskResult } from './types'

/**
 * POST a command that answers with the session's new state. `settle` runs in
 * the same tick as the store update, so both land in one render.
 */
async function command(
  api: SessionsApi,
  id: string,
  url: string,
  settle: (ok: boolean) => void,
): Promise<boolean> {
  let ok = true
  try {
    const data = await postJson(url, {})
    const state = normalizeState(data.state)
    if (state) {
      api.setState((store) => ({
        states: withState(store.states, id, state),
        error: null,
      }))
    }
  } catch (error) {
    ok = false
    api.setState({ error: errorMessage(error) })
  }
  settle(ok)
  return ok
}

/** Drop the queue, if there is one, and say how many prompts went and how. */
function dropAll(api: SessionsApi, id: string, how: string): void {
  const count = (api.getState().queues[id] ?? []).length
  if (count === 0) return
  dropQueue(api, id, `${count} queued message${count === 1 ? '' : 's'} ${how}`)
}

function interrupt(api: SessionsApi, id: string): Promise<boolean> {
  return command(api, id, sessionsApi.interrupt(id), (ok) => {
    // A refused interrupt leaves the turn running, and the compaction with it.
    if (ok) failCompaction(api, id)
  })
}

async function stopTask(
  api: SessionsApi,
  id: string,
  taskId: string,
): Promise<StopTaskResult | null> {
  const normalized = typeof taskId === 'string' ? taskId.trim() : ''
  if (!normalized) {
    api.setState({ error: 'Task id is empty.' })
    return null
  }
  try {
    const data = await postJson(sessionsApi.taskStop(id, normalized), {})
    api.setState({ error: null })
    return {
      ok: data.ok === true,
      taskId: stringValue(data.taskId) || normalized,
      response: toRecord(data.response) ?? {},
    }
  } catch (error) {
    api.setState({ error: errorMessage(error) })
    return null
  }
}

function stopAll(api: SessionsApi, id: string): Promise<boolean> {
  const { queues, states } = api.getState()
  const sending = (queues[id] ?? []).some((entry) => entry.state === 'sending')

  // Drop the app-side queue before interrupting. The interrupt's result can
  // arrive while the POST is in flight, and the drain would otherwise start
  // the next prompt the user just asked to discard.
  dropAll(api, id, 'dropped')
  deleteFiles(api, (queues[id] ?? []).flatMap((item) => item.attachments ?? []))
  // A refused interrupt leaves the turn running, and the compaction with it.
  const endCompaction = (ok: boolean) => { if (ok) failCompaction(api, id) }
  if (states[id]?.requesting === true || sending) {
    return command(api, id, sessionsApi.interrupt(id), endCompaction)
  }
  endCompaction(true)
  return Promise.resolve(true)
}

async function stop(api: SessionsApi, id: string): Promise<boolean> {
  // The CLI backlog, if any, dies with the process. The app-side prompts are
  // never written mid-turn: they stay, files too, and wait as when the process
  // ends by itself (decision 75). A result racing the stop must not drain the
  // next one: the drain is held until the answer is in, and after that the
  // state says that the process is stopping.
  const release = holdDrain(id)
  // A refused stop leaves the turn running, and the compaction with it.
  const ok = await command(api, id, sessionsApi.stop(id), (done) => { if (done) clearCompaction(api, id) })
  // The process usually still runs here; the frame with its end sets the
  // notice. That frame changes nothing if this answer already says it ended.
  if (ok && processEnded(api.getState().states[id])) keepQueueWaiting(api, id)
  release()
  return ok
}

export function processActions(
  api: SessionsApi,
): Pick<SessionsStore, 'interrupt' | 'stopTask' | 'stopAll' | 'stop'> {
  return {
    interrupt: (id) => interrupt(api, id),
    stopTask: (id, taskId) => stopTask(api, id, taskId),
    stopAll: (id) => stopAll(api, id),
    stop: (id) => stop(api, id),
  }
}
