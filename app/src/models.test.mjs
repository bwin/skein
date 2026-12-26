// The model catalogue the page fetches: which rows it keeps, what an error
// leaves on screen, how long it is reused, and which answer wins a race.
import test from 'node:test'
import assert from 'node:assert/strict'
import { reply, settle, startStore } from './sessions/store-harness.mjs'

const GET = 'GET /api/models'
const REFRESH = 'GET /api/models?refresh=1'

async function start(t, routes) {
  const page = await startStore(t, { routes, files: ['models.ts'] })
  const store = page.extra[0].useModelsStore
  return Object.assign(page, { models: () => store.getState() })
}

const row = (alias, extra = {}) => ({ alias, id: `id-${alias}`, label: alias || 'CLI default', context: null, kind: 'model', ...extra })
const catalog = (aliases) => ({ models: aliases.map((alias) => row(alias)), cliVersion: '2.0', cachedAt: 'then', source: 'cli' })
const aliases = (page) => page.models().catalog.models.map((model) => model.alias)

test('the catalogue keeps valid rows in order, once per alias, and cleans its fields', async (t) => {
  const page = await start(t, {
    [GET]: reply({
      models: [
        row('', { label: 'blank alias' }),
        row('', { kind: 'default', context: '1m' }),
        'not a row',
        row('odd', { kind: 'huge' }),
        row('nolabel', { label: '' }),
        row('opus', { context: '1m', id: 7 }),
        row('opus', { label: 'second opus' }),
        row('best', { kind: 'best', context: '200k' }),
      ],
      cliVersion: 7, cachedAt: null, source: 'probe', durationMs: 'x', totalCostUsd: null,
      partial: 'yes', probeErrors: ['timeout', 3],
    }),
  })
  await page.models().load()
  assert.deepEqual(page.models().catalog, {
    models: [
      { alias: '', id: 'id-', label: 'CLI default', context: '1m', kind: 'default' },
      { alias: 'opus', id: '', label: 'opus', context: '1m', kind: 'model' },
      { alias: 'best', id: 'id-best', label: 'best', context: null, kind: 'best' },
    ],
    cliVersion: '', cachedAt: '', source: 'cache', durationMs: 0, totalCostUsd: 0,
    partial: false, probeErrors: ['timeout'],
  })
  assert.deepEqual([page.models().loading, page.models().error], [false, null])
})

const FALLBACK = [
  '', 'best', 'opus', 'sonnet', 'haiku', 'fable', 'opusplan', 'sonnet[1m]', 'opus[1m]', 'fable[1m]',
]

test('a failed load shows why and the offline list', async (t) => {
  const page = await start(t, {
    [GET]: [
      reply({ models: [row('x', { kind: 'odd' })] }),
      reply('<html>', 200, 'text/html'),
      reply({ error: 'probe failed' }, 503),
      reply('down', 500, 'text/plain'),
    ],
  })
  const errors = []
  for (let call = 0; call < 4; call += 1) {
    await page.models().load()
    errors.push(page.models().error)
  }
  assert.deepEqual(errors, [
    'Model catalog is empty.', 'Model catalog response is not JSON.', 'probe failed', '/api/models: HTTP 500',
  ])
  const { models, source, partial, cliVersion } = page.models().catalog
  assert.deepEqual([source, partial, cliVersion], ['fallback', true, ''])
  assert.deepEqual(models.map((model) => model.alias), FALLBACK)
  assert.deepEqual(models.filter((model) => model.context === '1m').map((model) => model.kind), ['model', 'model', 'model'])
  assert.equal(models.every((model) => model.id === ''), true)
})

test('a failed refresh keeps the catalogue that was loaded', async (t) => {
  const page = await start(t, { [GET]: reply(catalog(['opus'])), [REFRESH]: reply({ error: 'busy' }, 503) })
  await page.models().load()
  await page.models().refresh()
  assert.deepEqual(page.sent(), [GET, REFRESH])
  assert.deepEqual([aliases(page), page.models().catalog.source, page.models().error], [['opus'], 'cli', 'busy'])
})

test('a loaded catalogue is reused for two minutes; a refresh always asks', async (t) => {
  const page = await start(t, { [GET]: [reply(catalog(['opus'])), reply(catalog(['haiku']))], [REFRESH]: reply(catalog(['fable'])) })
  t.mock.timers.enable({ apis: ['Date'], now: 1_000 })
  await page.models().load()
  assert.equal(page.models().loadedAt, 1_000)
  t.mock.timers.tick(119_999)
  await page.models().load()
  assert.deepEqual([page.sent(), aliases(page), page.models().loadedAt], [[GET], ['opus'], 1_000])
  t.mock.timers.tick(1)
  await page.models().load()
  assert.deepEqual([page.sent(), aliases(page), page.models().loadedAt], [[GET], ['haiku'], 121_000])
  await page.models().refresh()
  assert.deepEqual([page.sent(), aliases(page)], [[REFRESH], ['fable']])
})

test('a load while one runs asks nothing; a refresh aborts it and its late answer is dropped', async (t) => {
  let first
  const page = await start(t, {
    [GET]: (_body, signal) => new Promise((resolve) => { first = { resolve, signal } }),
    [REFRESH]: reply(catalog(['fable'])),
  })
  const loading = page.models().load()
  await settle()
  assert.equal(page.models().loading, true)
  await page.models().load()
  assert.deepEqual(page.sent(), [GET])
  await page.models().refresh()
  assert.equal(first.signal.aborted, true)
  assert.deepEqual([page.sent(), aliases(page), page.models().loading], [[REFRESH], ['fable'], false])
  first.resolve(reply(catalog(['opus'])))
  await loading
  assert.deepEqual([aliases(page), page.models().error], [['fable'], null])
  await page.models().load()
  assert.deepEqual([page.sent(), aliases(page)], [[], ['fable']], 'the refreshed catalogue is the cached one')
})

test('a load that fails because a refresh aborted it shows no error and no offline list', async (t) => {
  let answerRefresh
  const page = await start(t, {
    [GET]: (_body, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason))
    }),
    [REFRESH]: () => new Promise((resolve) => { answerRefresh = resolve }),
  })
  const loading = page.models().load()
  await settle()
  const refreshing = page.models().refresh()
  await loading
  const { catalog: shown, error, loading: busy } = page.models()
  assert.deepEqual([shown, error, busy], [null, null, true])
  answerRefresh(reply(catalog(['fable'])))
  await refreshing
  assert.deepEqual([aliases(page), page.models().error, page.models().loading], [['fable'], null, false])
})
