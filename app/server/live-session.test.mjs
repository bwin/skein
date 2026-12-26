// What a started session process gets: an environment without another account's
// credentials, and only content blocks Skein knows. The CLI is the fixture stub.
import test from 'node:test'
import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import os from 'node:os'
import { LiveSession } from './live-session.mjs'
import { once, useStubCli } from './stub-cli.mjs'

const REMOVED = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'ANTHROPIC_BASE_URL',
  'ANTHROPIC_MODEL',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
]

/** A running stub session and the spawn mock that started it. */
async function started(/** @type {import('node:test').TestContext} */ t) {
  useStubCli(t)
  const spawn = /** @type {import('node:test').Mock<any>} */ (/** @type {unknown} */ (childProcess.spawn))
  const live = new LiveSession({ claudeBin: 'unused' })
  t.after(() => live.dispose())
  live.start(/** @type {any} */ ({ cwd: os.tmpdir() }))
  await once(live, 'state', (state) => state.status === 'running')
  return { live, env: spawn.mock.calls[0].arguments[2].env }
}

test('variables that would bill another account do not reach the process; others do', async (t) => {
  const before = { ...process.env }
  t.after(() => {
    for (const name of [...REMOVED, 'SKEIN_TEST_KEPT']) {
      if (before[name] === undefined) delete process.env[name]
      else process.env[name] = before[name]
    }
  })
  for (const name of [...REMOVED, 'SKEIN_TEST_KEPT']) process.env[name] = 'set by the test'
  const { env } = await started(t)
  assert.deepEqual(REMOVED.filter((name) => name in env), [])
  assert.equal(env.SKEIN_TEST_KEPT, 'set by the test')
})

test('an unknown content block is refused and nothing is written or logged', async (t) => {
  const { live } = await started(t)
  const write = t.mock.method(live, 'writeLine')
  const events = live.state.events.length
  const known = { type: 'text', text: 'a note' }
  for (const block of [{ type: 'tool_result', content: 'x' }, { type: 'document' }, { type: undefined }]) {
    assert.throws(
      () => live.send('hello', [known, block]),
      { statusCode: 400, message: `Unsupported content block: ${block.type}` },
    )
  }
  assert.equal(write.mock.callCount(), 0)
  assert.equal(live.state.events.length, events)
  live.send('hello', [known])
  assert.equal(write.mock.callCount(), 1)
})
