// Local tests for the per-task stop prerequisite. No model calls, no spawn:
// a fake stdin captures the control frame and a fake registry exercises the
// HTTP route and its error mapping.
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import path from 'node:path'
import { LiveError } from './live-error.mjs'
import { normalizeTaskId } from './live-input.mjs'
import { LiveSession } from './live-session.mjs'
import { SessionRegistry } from './session-registry.mjs'
import { createSessionsHttp } from './sessions-http.mjs'
import { fakeRequest, fakeResponse as response, serverEnv } from './test-http.mjs'

// No test may look at the user's real files.
const ROOT = serverEnv('skein-task-stop-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')

function fakeLive() {
  const live = new LiveSession()
  live.state.status = 'running'
  live.state.sessionId = 'session-1'
  live.state.startedAt = Date.now()
  const writes = []
  live.child = {
    stdin: {
      writable: true,
      write(line) {
        writes.push(JSON.parse(line))
        return true
      },
    },
  }
  return { live, writes }
}

function request({
  method = 'POST',
  url = '/api/sessions/session-1/tasks/task-1/stop',
  headers = {},
} = {}) {
  return fakeRequest(method, url, undefined, headers)
}

class FakeRegistry extends EventEmitter {
  constructor(stopTask) {
    super()
    this.defaultCwd = 'C:\\fake'
    this.stopTaskImpl = stopTask
    this.call = null
  }

  useAttachments() {}

  states() {
    return []
  }

  async list() {
    return { sessions: [], defaultCwd: this.defaultCwd }
  }

  async stopTask(id, taskId) {
    this.call = { id, taskId }
    return this.stopTaskImpl(id, taskId)
  }

  dispose() {}
}

test('task ids are trimmed and only reject unsafe shapes', () => {
  assert.equal(normalizeTaskId(' a0b1c2d3e4f500001 '), 'a0b1c2d3e4f500001')
  assert.equal(normalizeTaskId('b0gard001'), 'b0gard001')

  for (const value of [null, undefined, 42, {}, '']) {
    assert.throws(() => normalizeTaskId(value), LiveError)
  }
  assert.throws(() => normalizeTaskId('   '), /empty/i)
  assert.throws(() => normalizeTaskId('x'.repeat(201)), /longer/i)
  assert.throws(() => normalizeTaskId('bad/task'), /malformed/i)
  assert.throws(() => normalizeTaskId('bad\\task'), /malformed/i)
  assert.throws(() => normalizeTaskId('bad\nid'), /malformed/i)
})

test('stopTask writes the stop_task control frame and resolves the response', async () => {
  const { live, writes } = fakeLive()
  const pending = live.stopTask('a0b1c2d3e4f500001')

  assert.equal(writes.length, 1)
  const frame = writes[0]
  assert.equal(frame.type, 'control_request')
  assert.equal(typeof frame.request_id, 'string')
  assert.deepEqual(frame.request, {
    subtype: 'stop_task',
    task_id: 'a0b1c2d3e4f500001',
  })

  live.handleControlResponse({
    response: {
      subtype: 'success',
      request_id: frame.request_id,
      response: {},
    },
  })
  assert.deepEqual(await pending, {})
})

test('stopTask maps a control refusal to 502', async () => {
  const { live, writes } = fakeLive()
  const pending = live.stopTask('task-1')
  live.handleControlResponse({
    response: {
      subtype: 'error',
      request_id: writes[0].request_id,
      error: 'stop_task is not supported in this context (callback not registered)',
    },
  })
  await assert.rejects(
    pending,
    (error) =>
      error instanceof LiveError &&
      error.statusCode === 502 &&
      /not supported/.test(error.message),
  )
})

test('stopTask maps a missing response to 504', async () => {
  const { live } = fakeLive()
  // Control timers are unref'd so a live session never holds the process
  // open. Keep this test's event loop alive until the rejection lands.
  const keepAlive = setInterval(() => {}, 5)
  try {
    await assert.rejects(
      live.stopTask('task-1', 20),
      (error) =>
        error instanceof LiveError &&
        error.statusCode === 504 &&
        /timed out/.test(error.message),
    )
  } finally {
    clearInterval(keepAlive)
  }
})

test('stopTask without a live process is 409', async () => {
  const live = new LiveSession()
  await assert.rejects(
    live.stopTask('task-1'),
    (error) => error instanceof LiveError && error.statusCode === 409,
  )
})

test('declarePerTaskStop sends the initialize capability and records it', async () => {
  const { live, writes } = fakeLive()
  const pending = live.declarePerTaskStop()

  assert.deepEqual(writes[0].request, {
    subtype: 'initialize',
    perTaskStopAffordance: true,
  })
  live.handleControlResponse({
    response: {
      subtype: 'success',
      request_id: writes[0].request_id,
      response: { commands: [] },
    },
  })
  assert.equal(await pending, true)
  assert.equal(live.state.perTaskStop, true)
  assert.equal(live.snapshot().perTaskStop, true)
})

test('registry stopTask reports 409 for an unknown or stopped session', async () => {
  const registry = new SessionRegistry({ defaultCwd: process.cwd() })

  await assert.rejects(
    registry.stopTask('missing', 'task-1'),
    (error) => error instanceof LiveError && error.statusCode === 409,
  )

  registry.records.set('stopped', {
    id: 'stopped',
    live: { state: { status: 'exited' }, stopTask: async () => ({}) },
  })
  await assert.rejects(
    registry.stopTask('stopped', 'task-1'),
    (error) => error instanceof LiveError && error.statusCode === 409,
  )

  const calls = []
  registry.records.set('live', {
    id: 'live',
    live: {
      state: { status: 'running' },
      stopTask: async (taskId) => {
        calls.push(taskId)
        return {}
      },
    },
  })
  assert.deepEqual(await registry.stopTask('live', 'task-1'), {
    ok: true,
    taskId: 'task-1',
    response: {},
  })
  assert.deepEqual(calls, ['task-1'])
})

test('HTTP route stops one task with a 200 and no body parsing', async () => {
  const registry = new FakeRegistry(async () => ({
    ok: true,
    taskId: 'task-1',
    response: {},
  }))
  const transport = createSessionsHttp(registry)
  const res = response()
  await transport.handler(
    request({
      url: '/api/sessions/session-1/tasks/a0b1c2d3e4f500001/stop',
    }),
    res,
  )
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.body(), { ok: true, taskId: 'task-1', response: {} })
  assert.deepEqual(registry.call, {
    id: 'session-1',
    taskId: 'a0b1c2d3e4f500001',
  })
  transport.close()
})

test('HTTP route validates method, ids and local origin', async () => {
  const registry = new FakeRegistry(async () => ({
    ok: true,
    taskId: 'task-1',
    response: {},
  }))
  const transport = createSessionsHttp(registry)

  const wrongMethod = response()
  await transport.handler(request({ method: 'GET' }), wrongMethod)
  assert.equal(wrongMethod.statusCode, 405)
  assert.match(wrongMethod.body().error, /POST/)

  const badSession = response()
  await transport.handler(
    request({ url: '/api/sessions/bad%20id/tasks/task-1/stop' }),
    badSession,
  )
  assert.equal(badSession.statusCode, 400)
  assert.match(badSession.body().error, /session id/i)

  const emptyTask = response()
  await transport.handler(
    request({ url: '/api/sessions/session-1/tasks/%20/stop' }),
    emptyTask,
  )
  assert.equal(emptyTask.statusCode, 400)
  assert.match(emptyTask.body().error, /task id/i)

  const slashTask = response()
  await transport.handler(
    request({ url: '/api/sessions/session-1/tasks/a%2Fb/stop' }),
    slashTask,
  )
  assert.equal(slashTask.statusCode, 400)
  assert.match(slashTask.body().error, /task id/i)

  const crossSite = response()
  await transport.handler(
    request({ headers: { 'sec-fetch-site': 'cross-site' } }),
    crossSite,
  )
  assert.equal(crossSite.statusCode, 403)
  assert.match(crossSite.body().error, /Cross-site/i)

  const crossOrigin = response()
  await transport.handler(
    request({ headers: { origin: 'http://evil.example' } }),
    crossOrigin,
  )
  assert.equal(crossOrigin.statusCode, 403)

  transport.close()
})

test('HTTP route keeps the existing 409/502/504 control mapping', async () => {
  for (const [statusCode, message] of [
    [409, 'Session is not live.'],
    [502, 'stop_task is not supported in this context.'],
    [504, 'Control request timed out after 10s.'],
  ]) {
    const registry = new FakeRegistry(async () => {
      throw new LiveError(message, statusCode)
    })
    const transport = createSessionsHttp(registry)
    const res = response()
    await transport.handler(request(), res)
    assert.equal(res.statusCode, statusCode)
    assert.equal(res.body().error, message)
    transport.close()
  }
})
