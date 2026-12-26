// The ratchet checks (check-size, check-selectors, check-css through lib-baseline,
// check-coverage) run as child processes on a copy. The scripts fix their folders
// when they load (APP_DIR is the folder above the script) and `--update` writes
// the baseline beside them, so they are never imported here and never run in the
// real tree: each test copies the real script and lib-baseline.mjs into its own
// folder under .reports/check-tests/check-ratchets-<pid>/ (ignored by git;
// packages still resolve from app/node_modules), writes a tiny source tree and a
// baseline there, and asserts the copy's exit code, output and baseline. The pid
// keeps two runs of this file at once (two check runs) out of each other's way.
import { after, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const APP = fileURLToPath(new URL('..', import.meta.url))
const HOME = path.join(APP, '.reports', 'check-tests')
const ROOT = path.join(HOME, `check-ratchets-${process.pid}`)
let next = 0

after(async () => {
  await rm(ROOT, { recursive: true, force: true, maxRetries: 5 })
  await rmdir(HOME).catch(() => {}) // only when empty: another test file may still use it
})

/**
 * A copy of scripts/<script> and lib-baseline.mjs (plus `extra` app files) in a
 * fresh folder, with `files` written into it (an object is written as JSON).
 * `run(...args)` runs the copy; `baseline(name)` reads the copy's baseline.
 */
async function sandbox(t, script, files, extra = []) {
  const dir = path.join(ROOT, String((next += 1)))
  t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 5 }))
  const put = async (rel, text) => {
    await mkdir(path.dirname(path.join(dir, rel)), { recursive: true })
    await writeFile(path.join(dir, rel), typeof text === 'string' ? text : JSON.stringify(text))
  }
  for (const rel of [`scripts/${script}`, 'scripts/lib-baseline.mjs', ...extra]) {
    await mkdir(path.dirname(path.join(dir, rel)), { recursive: true })
    await copyFile(path.join(APP, rel), path.join(dir, rel))
  }
  for (const [rel, text] of Object.entries(files)) await put(rel, text)
  const env = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  const run = (...args) => {
    assert.ok(dir.startsWith(HOME + path.sep), `the copy runs under .reports/check-tests: ${dir}`)
    return new Promise((resolve) => {
      execFile(process.execPath, [path.join(dir, 'scripts', script), ...args], { cwd: dir, env }, (error, stdout, stderr) =>
        resolve({ code: error ? error.code : 0, out: stdout + stderr }),
      )
    })
  }
  const baseline = async (name) => JSON.parse(await readFile(path.join(dir, 'scripts', 'baselines', name), 'utf8'))
  return { put, run, baseline }
}

/** Asserts the exit code and that every line in `lines` is in the output. */
function expect(result, code, ...lines) {
  assert.equal(result.code, code, result.out)
  for (const line of lines) assert.ok(result.out.includes(line), `missing "${line}" in:\n${result.out}`)
}

const lines = (n) => '// line\n'.repeat(n)
const fn = (n) => `function big() {\n${'  void 0\n'.repeat(n - 2)}}\n`
const ROOTS = ['src', 'server', 'electron', 'shared', 'scripts', 'tests']
const sizeBaseline = (files, functions = {}) => ({
  limits: { fileLines: 400, functionLines: 150 },
  roots: ROOTS,
  files,
  functions,
})

const sizeSuite = () => describe('check-size on a copy', { concurrency: true }, () => {
  test('a listed file passes at its count and fails one line over it; --update then writes nothing', async (t) => {
    const before = sizeBaseline({ 'src/big.ts': 401 })
    const box = await sandbox(t, 'check-size.mjs', { 'src/big.ts': lines(401), 'scripts/baselines/size.json': before })
    expect(await box.run(), 0, 'size: 1 files over 400 lines, 0 functions over 150 lines', 'PASS size ratchet')
    await box.put('src/big.ts', lines(402))
    expect(await box.run(), 1, 'FAIL size ratchet', 'file grew: src/big.ts 401 -> 402')
    expect(await box.run('--update'), 1, 'file grew: src/big.ts 401 -> 402')
    assert.deepEqual(await box.baseline('size.json'), before)
  })

  test('a file or function that is not listed may not be over the limit', async (t) => {
    const box = await sandbox(t, 'check-size.mjs', {
      'src/new.ts': lines(401),
      'src/fn.ts': fn(151),
      'scripts/baselines/size.json': sizeBaseline({}),
    })
    expect(
      await box.run(),
      1,
      'new file over the limit: src/new.ts (401)',
      'new function over the limit: src/fn.ts::big#1 (151)',
    )
  })

  test('smaller counts pass and --update lowers them and drops what is gone', async (t) => {
    const box = await sandbox(t, 'check-size.mjs', {
      'src/big.ts': lines(402),
      'src/fn.ts': fn(151),
      'scripts/baselines/size.json': sizeBaseline({ 'src/big.ts': 410, 'src/gone.ts': 420 }, { 'src/fn.ts::big#1': 160 }),
    })
    expect(await box.run(), 0, 'size: 1 files over 400 lines, 1 functions over 150 lines', 'PASS size ratchet')
    expect(await box.run('--update'), 0, 'baseline written: scripts/baselines/size.json')
    assert.deepEqual(await box.baseline('size.json'), sizeBaseline({ 'src/big.ts': 402 }, { 'src/fn.ts::big#1': 151 }))
  })
})

const clash = { 'src/a.css': '.x { color: red; }\n', 'src/b.css': '.x { color: blue; }\n' }

const selectorsSuite = () => describe('check-selectors on a copy', { concurrency: true }, () => {
  test('a listed selector passes in its files and fails in one file more; --update then writes nothing', async (t) => {
    const before = { selectors: { '.x': ['src/a.css', 'src/b.css'] } }
    const box = await sandbox(t, 'check-selectors.mjs', { ...clash, 'scripts/baselines/selectors.json': before })
    expect(await box.run(), 0, 'selectors in two stylesheets: 1 (baseline 1)', 'PASS selectors in two stylesheets')
    await box.put('src/c.css', '.x { margin: 0; }\n')
    expect(await box.run(), 1, 'selector now also defined in src/c.css: .x')
    expect(await box.run('--update'), 1, 'selector now also defined in src/c.css: .x')
    assert.deepEqual(await box.baseline('selectors.json'), before)
  })

  test('a selector in two files that is not listed fails', async (t) => {
    const box = await sandbox(t, 'check-selectors.mjs', { ...clash, 'scripts/baselines/selectors.json': { selectors: {} } })
    expect(await box.run(), 1, 'new selector in 2 files: .x  (src/a.css, src/b.css)')
  })

  test('a resolved clash is noted and --update drops it', async (t) => {
    const box = await sandbox(t, 'check-selectors.mjs', {
      ...clash,
      'src/a.css': '.x { color: red; }\n.y { color: red; }\n',
      'scripts/baselines/selectors.json': { selectors: { '.x': ['src/a.css', 'src/b.css'], '.y': ['src/a.css', 'src/b.css'] } },
    })
    expect(await box.run(), 0, 'note: resolved, drop from baseline (--update): .y', 'PASS selectors in two stylesheets')
    expect(await box.run('--update'), 0, 'baseline written: scripts/baselines/selectors.json')
    assert.deepEqual(await box.baseline('selectors.json'), { selectors: { '.x': ['src/a.css', 'src/b.css'] } })
  })
})

const hex = (rules) => ({ rules: { 'raw-hex-colour': rules } })

const cssSuite = () => describe('check-css (lib-baseline ratchetPerFile) on a copy', { concurrency: true }, () => {
  test('a listed count passes and one finding over it fails; --update then writes nothing', async (t) => {
    const before = hex({ 'src/a.css': 1 })
    const box = await sandbox(t, 'check-css.mjs', {
      'src/a.css': '.a { color: #fff; }\n',
      'scripts/baselines/stylelint.json': before,
    })
    expect(await box.run(), 0, 'raw-hex-colour: 1 in 1 file(s)', 'PASS css ratchet')
    await box.put('src/a.css', '.a { color: #fff; }\n.b { color: #000; }\n')
    expect(await box.run(), 1, 'FAIL css ratchet', 'raw-hex-colour: src/a.css has 2 (baseline 1), at line 1, 2.')
    expect(await box.run('--update'), 1, 'raw-hex-colour: src/a.css has 2 (baseline 1)')
    assert.deepEqual(await box.baseline('stylelint.json'), before)
  })

  test('a file that is not listed may have no finding', async (t) => {
    const box = await sandbox(t, 'check-css.mjs', {
      'src/a.css': '.a { color: #fff; }\n',
      'src/b.css': '.b { z-index: 3; }\n',
      'scripts/baselines/stylelint.json': hex({ 'src/a.css': 1 }),
    })
    expect(await box.run(), 1, 'raw-z-index: src/b.css has 1 (baseline 0), at line 1.')
  })

  test('a count that went down is noted and --update lowers it', async (t) => {
    const box = await sandbox(t, 'check-css.mjs', {
      'src/a.css': '.a { color: #fff; }\n',
      'scripts/baselines/stylelint.json': { rules: { 'raw-hex-colour': { 'src/a.css': 2 }, 'raw-z-index': { 'src/gone.css': 1 } } },
    })
    expect(
      await box.run(),
      0,
      'note: raw-hex-colour src/a.css is down to 1 (baseline 2); run with --update',
      'note: raw-z-index src/gone.css is down to 0 (baseline 1); run with --update',
      'PASS css ratchet',
    )
    expect(await box.run('--update'), 0, 'baseline written: scripts/baselines/stylelint.json')
    assert.deepEqual(await box.baseline('stylelint.json'), hex({ 'src/a.css': 1 }))
  })

  test('a rule in never fails on one finding even when the baseline lists it', async (t) => {
    const before = { rules: { 'version-name': { 'src/a.css': 1 } } }
    const box = await sandbox(t, 'check-css.mjs', {
      'src/a.css': '.is-v08 { margin: 0; }\n',
      'scripts/baselines/stylelint.json': before,
    })
    expect(await box.run(), 1, 'version-name: 1 in 1 file(s)', 'version-name: src/a.css has 1 (baseline 0), at line 1.')
    expect(await box.run('--update'), 1, 'version-name: src/a.css has 1 (baseline 0)')
    assert.deepEqual(await box.baseline('stylelint.json'), before)
  })
})

/** The coverage table check-coverage loads through loadTs. */
const stories = (rows) =>
  `export const STORIES = [{ id: 'one' }]\nexport const COVERAGE = ${JSON.stringify(rows)}\n`
const components = { 'src/components/A.tsx': 'export const A = 1\n', 'src/components/B.tsx': 'export const B = 1\n' }
const rowA = { file: 'A.tsx', status: 'story', story: 'one', note: 'shown' }

const coverageSuite = () => describe('check-coverage on a copy', { concurrency: true }, () => {
  const coverage = (t, rows, withoutRow) =>
    sandbox(
      t,
      'check-coverage.mjs',
      {
        ...components,
        'src/storybook/stories/index.ts': stories(rows),
        'scripts/baselines/coverage.json': { withoutRow },
      },
      ['tests/helpers/load-ts.mjs'],
    )

  test('a component file without a row fails unless the baseline lists it', async (t) => {
    const box = await coverage(t, [rowA], [])
    expect(await box.run(), 1, 'src/components/B.tsx has no coverage row (add one to a story file)')
    await box.put('scripts/baselines/coverage.json', { withoutRow: ['B.tsx'] })
    expect(await box.run(), 0, 'coverage: 2 files under src/components, 1 rows, 1 without a row (baseline 1)', 'PASS storybook coverage')
  })

  test('a row naming a story that no story defines fails', async (t) => {
    const box = await coverage(t, [{ ...rowA, story: 'none' }, { ...rowA, file: 'B.tsx' }], [])
    expect(await box.run(), 1, 'row "A.tsx": story "none" is not defined by any story')
  })

  test('a file that has a row now is noted and --update drops it', async (t) => {
    const box = await coverage(t, [rowA], ['A.tsx', 'B.tsx'])
    expect(await box.run(), 0, 'note: A.tsx has a row now, drop it from the baseline (--update)', 'PASS storybook coverage')
    expect(await box.run('--update'), 0, 'baseline written: scripts/baselines/coverage.json')
    assert.deepEqual(await box.baseline('coverage.json'), { withoutRow: ['B.tsx'] })
  })
})

// The suites run side by side: each test waits on child processes only.
describe('ratchet checks', { concurrency: true }, () => {
  cssSuite()
  coverageSuite()
  sizeSuite()
  selectorsSuite()
})
