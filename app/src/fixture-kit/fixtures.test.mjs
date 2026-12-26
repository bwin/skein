// What every fixture must be: the same on each load, free of home paths, and
// out of the production bundle.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const SRC = fileURLToPath(new URL('..', import.meta.url))
// The data modules of the kit: what the storybook, the gallery and the
// scenarios import. Every specimen is one, read from its folder.
const SPECIMENS = readdirSync(path.join(SRC, 'fixture-kit/specimens'))
  .filter((name) => name.endsWith('.ts'))
  .sort()
const ENTRIES = [
  'fixture-kit/clock.ts',
  'fixture-kit/images.ts',
  'fixture-kit/shared.ts',
  'fixture-kit/workspace.ts',
  'fixture-kit/scenarios/index.ts',
  'fixture-kit/scenarios/crew-two.ts',
  ...SPECIMENS.map((name) => `fixture-kit/specimens/${name}`),
]

const sources = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .map((name) => name.replaceAll('\\', '/'))
  .filter((name) => /\.tsx?$/.test(name))
const read = (name) => readFileSync(path.join(SRC, name), 'utf8')

const load = async () => {
  const modules = await loadTs(ENTRIES.map((name) => path.join(SRC, name)))
  return modules.map((module) => JSON.stringify({ ...module }))
}

/** Every array of stream events inside a value. */
function eventLists(value, found = []) {
  if (!value || typeof value !== 'object') return found
  if (Array.isArray(value) && typeof value[0]?.uuid === 'string') found.push(value)
  for (const item of Object.values(value)) eventLists(item, found)
  return found
}

test('fixtures are the same on every load and carry no home path', async () => {
  const first = await load()
  assert.deepEqual(await load(), first)
  for (const [index, text] of first.entries()) {
    assert.doesNotMatch(text, /[A-Z]:\\\\Users\\\\|\/home\/|\/Users\//, ENTRIES[index])
  }
})

test('event ids are unique within a stream', async () => {
  const lists = (await load()).flatMap((text) => eventLists(JSON.parse(text)))
  assert.ok(lists.length > 10, `only ${lists.length} streams found`)
  for (const list of lists) {
    const ids = list.map((event) => event.uuid).filter(Boolean)
    assert.equal(new Set(ids).size, ids.length)
  }
})

test('fixture sources use the fixture clock and no random value', () => {
  const data = sources.filter((name) =>
    /^fixture-kit\/(scenarios|specimens)\/|^fixture-kit\/[^/]+$/.test(name),
  )
  for (const name of [...data, ...ENTRIES]) {
    assert.doesNotMatch(read(name), /Math\.random|crypto\./, name)
    // The clock itself replaces `Date`; a scenario stamps the moment it is seeded.
    if (name.endsWith('/clock.ts') || name.endsWith('/scenario.ts')) continue
    assert.doesNotMatch(read(name), /Date\.now|new Date\(\)/, name)
  }
})

test('only the fixture pages and main.tsx import the kit', () => {
  const importers = sources.filter(
    (name) =>
      !/^(fixture-kit|storybook|mock)\//.test(name) && /fixture-kit\//.test(read(name)),
  )
  assert.deepEqual(importers.sort(), ['main.tsx'])
})

test('main.tsx reaches no store before the fixture page is prepared', () => {
  const main = read('main.tsx')
  const local = [...main.matchAll(/^import\s(?:[^'\n]*\sfrom\s)?'(\.[^']+)'/gm)].map(
    (match) => match[1],
  )
  assert.deepEqual(
    local.filter((name) => !/\.(css|png)$/.test(name)),
    [],
  )
  const order = [
    'installFixturePage()',
    'installStoreStubs()',
    "import('./storybook/Storybook')",
    "import('./mock/MockGallery')",
  ]
  const positions = order.map((text) => main.indexOf(text))
  assert.ok(positions.every((position) => position > 0))
  assert.deepEqual([...positions].sort((a, b) => a - b), positions)

  // The modules that prepare the page import no store either.
  for (const name of ['fixture-page', 'network-guard', 'clock']) {
    const imports = [...read(`fixture-kit/${name}.ts`).matchAll(/from '([^']+)'/g)]
    for (const [, target] of imports) {
      assert.match(target, /^(\.\.\/storage|\.\/clock|\.\/network-guard)$/)
    }
  }
  assert.doesNotMatch(read('storage.ts'), /^import /m)
})
