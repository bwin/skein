// What a session cost: the highest cumulative total a live buffer reports, the
// disk total plus what a process here spent, the index's reading of the
// `cost-state` lines, the registry's handling of results and of a resume, and
// the cost the imported result row carries. Every expected number is written
// out. No CLI: the session process is replaced by a recorder.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { knownCost, lastResultCost } from './live-history.mjs'
import { loadSession } from './session-loader.mjs'
import { SessionIndex } from './session-index.mjs'
import { SessionRegistry } from './session-registry.mjs'
import { helloTranscript, replaceProcess, serverEnv, tempProject, writeTranscript } from './test-http.mjs'

const ROOT = serverEnv('skein-session-cost-')
process.env.SKEIN_ATTACHMENTS_DIR = path.join(ROOT, 'attachments')

const ID = 'a0b1c2d3-0000-4000-8000-0000000000c5'

/** A buffered live event of a result with this cost. */
const result = (cost) => ({ event: { type: 'result', total_cost_usd: cost } })

test('a live buffer reports its highest result cost and ignores everything else', () => {
  assert.equal(lastResultCost([
    result(0.25),
    { event: { type: 'assistant', total_cost_usd: 9 } },
    result(1.5),
    result(0),
    result('2'),
    result(Number.NaN),
    {},
  ]), 1.5)
  assert.equal(lastResultCost([]), null)
  assert.equal(lastResultCost([result(null), result(Infinity)]), null)
})

/** What `knownCost` reads of a registry record. */
const record = (lastResult, baseCost, events = []) => ({ lastResultCost: lastResult, baseCost, live: { state: { events } } })

test('the known cost is the disk total plus the live spend, never below what the index knows', () => {
  assert.equal(knownCost({ costUsd: 1 }, record(0.5, 1)), 1.5)
  assert.equal(knownCost({ costUsd: 3 }, record(0.5, 1)), 3)
  assert.equal(knownCost({ costUsd: null }, record(null, 0, [result(0.25), result(0.75)])), 0.75)
  assert.equal(knownCost({ costUsd: 1.25 }, record(null, 2)), 2)
  assert.equal(knownCost({ costUsd: null }, record(0, 1)), 1)
  assert.equal(knownCost({ costUsd: 'x' }, record(0.5, 0)), 0.5)
})

test('with nothing spent here the known cost is what the index says', () => {
  assert.equal(knownCost({ costUsd: 1.25 }, record(null, 0)), 1.25)
  assert.equal(knownCost({ costUsd: null }, record(null, 0)), null)
  assert.equal(knownCost({}, record(null, 0)), undefined)
})

/** A disk session whose log ends with `cost-state` lines of these values. */
function diskSession(costStates) {
  const dir = tempProject(ROOT)
  writeTranscript(dir, ID, helloTranscript('default'))
  const lines = costStates.map(([totalCostUSD, totalDuration]) => JSON.stringify({ type: 'cost-state', totalCostUSD, totalDuration }))
  fs.appendFileSync(path.join(dir.project, `${ID}.jsonl`), lines.map((line) => `${line}\n`).join(''))
  return dir
}

test('the index lists the highest cost-state total and the last duration', async () => {
  const dir = diskSession([[0.5, 1000], [1.5, 4000], [0, 4500], ['9', 'x']])
  const meta = await new SessionIndex({ projectsDir: dir.projects, defaultCwd: dir.cwd }).get(ID)
  assert.equal(meta.costUsd, 1.5)
  assert.equal(meta.totalDuration, 4500)
})

test('a log without cost-state lists no cost and no duration', async () => {
  const dir = diskSession([])
  const meta = await new SessionIndex({ projectsDir: dir.projects, defaultCwd: dir.cwd }).get(ID)
  assert.equal(meta.costUsd, null)
  assert.equal(meta.totalDuration, null)
})

test('the imported result row carries the listed cost and duration when they are numbers', async () => {
  const dir = diskSession([])
  const filePath = path.join(dir.project, `${ID}.jsonl`)
  const options = { cliVersion: 'test-cli 1.0', contextWindowCacheFile: path.join(dir.root, 'none.json') }
  const row = async (entry) => {
    const loaded = await loadSession({ id: ID, filePath, updatedAt: 1, ...entry }, options)
    return loaded.events.at(-1)?.event
  }
  const listed = await row({ costUsd: 1.5, totalDuration: 4500 })
  assert.equal(listed.total_cost_usd, 1.5)
  assert.equal(listed.duration_ms, 4500)
  const unlisted = await row({ costUsd: '1.5', totalDuration: null })
  assert.equal(unlisted.total_cost_usd, null)
  assert.equal(unlisted.duration_ms, null)
})

/** A registry over a disk session that cost 1.5, its process replaced. */
function registryAt(t) {
  replaceProcess(t)
  const registry = new SessionRegistry(diskSession([[1.5, 4000]]).registryOptions)
  t.after(() => registry.dispose())
  const listed = async () => (await registry.list()).sessions.find((session) => session.id === ID).costUsd
  const emit = (cost) => registry.records.get(ID).live.emit('event', result(cost))
  return { registry, listed, emit }
}

test('a live result adds to the disk total; an aborted $0 result does not lower it', async (t) => {
  const { registry, listed, emit } = registryAt(t)
  await registry.send(ID, 'go')
  assert.equal(await listed(), 1.5)
  emit(0.25)
  assert.equal(await listed(), 1.75)
  emit(0)
  assert.equal(await listed(), 1.75)
  emit('3')
  assert.equal(await listed(), 1.75)
  emit(0.5)
  assert.equal(await listed(), 2)
})

test('a resumed session keeps what its stopped process spent', async (t) => {
  const { registry, listed, emit } = registryAt(t)
  await registry.send(ID, 'go')
  emit(0.25)
  const live = registry.records.get(ID).live
  live.state = { ...live.state, status: 'exited' }
  await registry.send(ID, 'again')
  assert.equal(await listed(), 1.75)
  emit(0.5)
  assert.equal(await listed(), 2.25)
})
