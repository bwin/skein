// `npm run coverage:unit [-- <test files or globs>]`: the unit tests with coverage.
// With no arguments it runs the files of the "test" script in package.json.
//
//  - server/ and shared/: Node's own coverage (--experimental-test-coverage),
//    read from its lcov output. Test files and test helpers are left out.
//  - src/: loadTs runs TypeScript through Vite's SSR loader, which Node's report
//    does not see. The raw V8 data (NODE_V8_COVERAGE) is mapped back to the
//    source through the source map of Vite's transform, made again here with
//    the server of tests/helpers/load-ts.mjs (createTsServer).
//
// Output: .reports/coverage/unit/report.txt, summary.json, lcov.info and raw/.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { createTsServer } from '../../tests/helpers/load-ts.mjs'
import { APP_DIR, NOT_PRODUCTION, appRelative, freshFolder, runTests, serverFiles, srcFiles, writeReport } from './lib.mjs'
import { FileCoverage, prepareModule, rowsOf } from './v8-map.mjs'

const pair = (hit, total) => [Number(hit ?? 0), Number(total ?? 0)]

/** lcov records → report rows; the function names Node invents become "(anon)". */
function lcovRows(text) {
  const rows = []
  for (const record of text.split('end_of_record')) {
    const file = /^SF:(.*)$/m.exec(record)?.[1]
    if (!file) continue
    const value = (key) => new RegExp(`^${key}:(\\d+)$`, 'm').exec(record)?.[1]
    const declared = [...record.matchAll(/^FN:(\d+),(.*)$/gm)].map(([, line, name]) => ({ line: Number(line), name }))
    const counts = new Map([...record.matchAll(/^FNDA:(\d+),(.*)$/gm)].map(([, count, name]) => [name, Number(count)]))
    const uncalled = declared
      .filter(({ name }) => counts.get(name) === 0)
      .map(({ line, name }) => ({ name: /^anonymous_\d+$/.test(name) ? '(anon)' : name, line }))
    rows.push({
      file: appRelative(path.resolve(APP_DIR, file)),
      lines: pair(value('LH'), value('LF')),
      branches: pair(value('BRH'), value('BRF')),
      functions: pair(value('FNH'), value('FNF')),
      uncalled,
    })
  }
  return rows.sort((a, b) => a.file.localeCompare(b.file))
}

/** Every instance of a production src/ module in the raw V8 files: path → functions[]. */
function srcInstances(rawFolder) {
  const production = new Set(srcFiles())
  const instances = new Map()
  for (const name of readdirSync(rawFolder)) {
    if (!name.endsWith('.json')) continue
    for (const script of JSON.parse(readFileSync(path.join(rawFolder, name), 'utf8')).result) {
      if (/^(?:file|node|data):/.test(script.url) || !path.isAbsolute(script.url)) continue
      const file = appRelative(path.resolve(script.url))
      if (!file || !production.has(file)) continue
      if (!instances.has(script.url)) instances.set(script.url, [])
      instances.get(script.url).push(script.functions)
    }
  }
  return instances
}

const escapeRegExp = (text) => text.replace(/[$\\]/g, '\\$&')

/**
 * Length of the wrapper Vite puts around a module: the V8 offset of a named
 * function minus its position in the transformed code. The most common value wins.
 */
function wrapperLength(code, instances) {
  const votes = new Map()
  for (const fn of instances.flat()) {
    if (!/^[\w$]+$/.test(fn.functionName) || fn.functionName === 'get') continue
    const at = code.search(new RegExp(`(?:async\\s+)?function\\s*\\*?\\s*${escapeRegExp(fn.functionName)}\\s*\\(`))
    if (at === -1) continue
    const length = fn.ranges[0].startOffset - at
    votes.set(length, (votes.get(length) ?? 0) + 1)
  }
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}

async function srcRows(rawFolder) {
  const instances = srcInstances(rawFolder)
  const server = await createTsServer()
  const byFile = new Map()
  const pending = []
  try {
    for (const [url, runs] of instances) {
      const result = await server.transformRequest(url, { ssr: true })
      if (!result?.map) throw new Error(`Vite returned no source map for ${url}`)
      const prefix = wrapperLength(result.code, runs)
      if (prefix === undefined) {
        pending.push([url, result, runs])
        continue
      }
      addRuns(byFile, url, result, runs, prefix)
    }
    // A module with no named function takes the length found in the others.
    const common = mostCommon([...byFile.values()].map((entry) => entry.prefix))
    for (const [url, result, runs] of pending) addRuns(byFile, url, result, runs, common ?? 0)
  } finally {
    await server.close()
  }
  return rowsOf(new Map([...byFile].map(([file, entry]) => [file, entry.coverage])))
}

function addRuns(byFile, url, result, runs, prefix) {
  const module = prepareModule(result.code, result.map)
  const coverage = new FileCoverage()
  for (const functions of runs) coverage.add(module, functions, prefix)
  byFile.set(appRelative(path.resolve(url)), { coverage, prefix })
}

function mostCommon(values) {
  const counts = new Map()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
}

const folder = freshFolder('unit')
const raw = path.join(folder, 'raw')
const lcov = path.join(folder, 'lcov.info')
const status = runTests({
  scriptName: 'test',
  args: process.argv.slice(2),
  extraFlags: [
    '--experimental-test-coverage',
    '--test-coverage-include=server/**',
    '--test-coverage-include=shared/**',
    ...NOT_PRODUCTION.map((pattern) => `--test-coverage-exclude=${pattern}`),
    '--test-reporter=spec',
    '--test-reporter-destination=stdout',
    '--test-reporter=lcov',
    `--test-reporter-destination=${lcov}`,
  ],
  env: { NODE_V8_COVERAGE: raw },
})

writeReport(folder, 'Unit test coverage (npm run coverage:unit)', [
  { title: 'server/ and shared/ (Node coverage, test files and helpers left out)', files: lcovRows(readFileSync(lcov, 'utf8')), present: serverFiles() },
  { title: 'src/ in unit tests (raw V8 data through Vite source maps)', files: await srcRows(raw), present: srcFiles() },
])
if (status !== 0) console.error(`\nThe tests failed (exit ${status}); the figures above are from that run.`)
process.exitCode = status
