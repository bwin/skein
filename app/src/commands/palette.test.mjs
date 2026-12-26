import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { parsePaletteInput, rankResults, paletteCommands, isRunningStatus, isPaletteToggle } = await loadTs(
  new URL('./palette.ts', import.meta.url),
)

test('parsePaletteInput: commands unless it starts with @', () => {
  assert.deepEqual(parsePaletteInput('  new '), { mode: 'commands', query: 'new' })
  assert.deepEqual(parsePaletteInput('@'), { mode: 'sessions', query: '' })
  assert.deepEqual(parsePaletteInput('@sess'), { mode: 'sessions', query: '' })
  assert.deepEqual(parsePaletteInput('@sess x'), { mode: 'sessions', query: 'x' })
  assert.deepEqual(parsePaletteInput('@session'), { mode: 'sessions', query: 'session' })
})

test('paletteCommands: the session commands need a session', () => {
  const ids = (list) => list.map((command) => command.id)
  assert.deepEqual(ids(paletteCommands(false, false)), ['new', 'mock'])
  assert.deepEqual(ids(paletteCommands(true, true)), ['new', 'close', 'stop', 'copy', 'mock'])
  const running = paletteCommands(true, true)
  const idle = paletteCommands(true, false)
  assert.equal(running[1].hint, 'stop + deselect')
  assert.equal(idle[1].hint, 'deselect · keep on disk')
  assert.equal(running[2].hint, 'keep selection')
  assert.equal(idle[2].hint, 'not attached')
})

const session = (id, title, status = 'idle') => ({
  id,
  title,
  status,
  project: '',
  cwd: '',
  slug: '',
  updatedAt: 0,
})

test('rankResults: no query keeps the list order, and ties keep it', () => {
  const commands = paletteCommands(true, true)
  const all = rankResults({ mode: 'commands', query: '' }, commands, [], {})
  assert.deepEqual(
    all.map((result) => result.key),
    commands.map((command) => command.id),
  )
  const twin = (id) => ({ id, label: 'same label', hint: '', keywords: 'same' })
  const tied = rankResults(
    { mode: 'commands', query: 'same' },
    [twin('b'), twin('a'), twin('c')],
    [],
    {},
  )
  assert.deepEqual(
    tied.map((result) => result.key),
    ['b', 'a', 'c'],
  )
  const best = rankResults({ mode: 'commands', query: 'copy' }, commands, [], {})
  assert.equal(best[0].key, 'copy')
})

test('rankResults: a session takes its live status before the disk status', () => {
  const sessions = [session('a', 'alpha'), session('b', 'beta', 'exited')]
  const results = rankResults({ mode: 'sessions', query: '' }, [], sessions, {
    a: { status: 'working' },
  })
  const status = Object.fromEntries(results.map((result) => [result.key, result.status]))
  assert.deepEqual(status, { a: 'working', b: 'exited' })
  assert.equal(results.length, 2)
})

test('rankResults: a session query drops what does not match and ranks the rest by score', () => {
  const sessions = [session('x', 'tmax'), session('m', 'max'), session('z', 'zeta')]
  const results = rankResults({ mode: 'sessions', query: 'max' }, [], sessions, {})
  assert.deepEqual(
    results.map((result) => [result.key, result.score]),
    [['m', 1_000_170], ['x', 1_000_079]],
  )
  assert.deepEqual(rankResults({ mode: 'sessions', query: 'qqq' }, [], sessions, {}), [])
})

test('rankResults: a command query drops the commands it does not match', () => {
  const commands = paletteCommands(true, true)
  const keys = (query) => rankResults({ mode: 'commands', query }, commands, [], {}).map((result) => result.key)
  assert.deepEqual(keys('gallery'), ['mock'])
  assert.deepEqual(keys('qqq'), [])
})

test('isRunningStatus: starting, active and working run; idle, exited and error do not', () => {
  const statuses = ['starting', 'active', 'working', 'idle', 'exited', 'error']
  assert.deepEqual(statuses.map(isRunningStatus), [true, true, true, false, false, false])
})

test('isPaletteToggle: Ctrl or Cmd with K and no other modifier', () => {
  const key = (extra) => ({ key: 'k', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...extra })
  const cases = [
    [{ ctrlKey: true }, true],
    [{ metaKey: true }, true],
    [{ ctrlKey: true, key: 'K' }, true],
    [{}, false],
    [{ ctrlKey: true, altKey: true }, false],
    [{ metaKey: true, shiftKey: true }, false],
    [{ ctrlKey: true, key: 'j' }, false],
  ]
  for (const [extra, expected] of cases) assert.equal(isPaletteToggle(key(extra)), expected, JSON.stringify(extra))
})
