// `npm run coverage:ui [-- <test files or globs>]`: the Playwright tests with
// Chromium's JS coverage. With no arguments it runs the files of the "test:ui"
// script in package.json. Chromium stays headless; no test file changes: the
// recording is done by ui-preload.mjs, loaded through NODE_OPTIONS.
//
// Every page's coverage is mapped back to src/ through the inline source map
// Vite serves with each module, and merged per source file. A function is
// identified across page loads by its source line and column.
//
// Output: .reports/coverage/ui/report.txt, summary.json and raw/ (one file per
// page load or recorded failure, named by pid, random bytes and a sequence, plus
// each served module once under raw/src/). The merge ORs every file, so several
// loads of one page add up like several pages. A self-check in the report lists
// test files that left no data and the recorded failures.
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { freshFolder, runTests, srcFiles, testFiles, writeReport } from './lib.mjs'
import { FileCoverage, prepareModule, rowsOf } from './v8-map.mjs'

const INLINE_MAP = /\/\/# sourceMappingURL=data:application\/json;(?:charset=utf-8;)?base64,([A-Za-z0-9+/=]+)\s*$/

function served(raw, hash, modules) {
  if (!modules.has(hash)) {
    const source = readFileSync(path.join(raw, 'src', `${hash}.js`), 'utf8')
    const map = INLINE_MAP.exec(source)
    modules.set(hash, map ? prepareModule(source, JSON.parse(Buffer.from(map[1], 'base64').toString('utf8'))) : null)
  }
  return modules.get(hash)
}

/** Every raw file: `{ test, entries }` for a page load, `{ test, failure }` for a failed start or read. */
function rawRecords(raw) {
  return readdirSync(raw)
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(raw, name), 'utf8')))
}

function srcRows(raw, records) {
  const production = new Set(srcFiles())
  const modules = new Map()
  const byFile = new Map()
  const unmapped = new Set()
  for (const record of records) {
    for (const entry of record.entries ?? []) {
      const file = entry.path.slice(1)
      if (!production.has(file)) continue
      const module = served(raw, entry.hash, modules)
      if (!module) {
        unmapped.add(file)
        continue
      }
      if (!byFile.has(file)) byFile.set(file, new FileCoverage())
      byFile.get(file).add(module, entry.functions, 0)
    }
  }
  for (const file of unmapped) console.warn(`no inline source map for ${file}; left out`)
  return rowsOf(byFile)
}

/**
 * Sentences that say whether data is missing: test files of this run with no
 * page load recorded (each test file today opens a page of the app, so none
 * should be listed), and the recorded failures to start or read coverage.
 */
function selfCheck(ran, records) {
  const withData = new Set(records.filter((record) => record.entries).map((record) => record.test))
  const silent = ran.filter((file) => !withData.has(file))
  const failures = records.filter((record) => record.failure)
  if (silent.length === 0 && failures.length === 0) {
    return [`Self-check: all ${ran.length} test files left coverage data, and no page failed to start or read its coverage.`]
  }
  const out = []
  if (silent.length > 0) {
    out.push(`Self-check: ${silent.length} of ${ran.length} test files left no coverage data, so their calls are missing: ${silent.join(', ')}.`)
  }
  if (failures.length > 0) {
    const counts = new Map()
    for (const { test, failure } of failures) {
      const key = `${test} (${failure.step}: ${failure.message})`
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
    const list = [...counts].map(([key, count]) => (count > 1 ? `${key} ×${count}` : key))
    out.push(`Self-check: ${failures.length} pages failed to start or read their coverage: ${list.join('; ')}.`)
  }
  return out
}

const folder = freshFolder('ui')
const raw = freshFolder('ui', 'raw')
const preload = `--import=${pathToFileURL(path.join(import.meta.dirname, 'ui-preload.mjs')).href}`
const args = process.argv.slice(2)
const status = runTests({
  scriptName: 'test:ui',
  args,
  extraFlags: [],
  env: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, preload].filter(Boolean).join(' '),
    COVERAGE_UI_OUT: raw,
  },
})

const UNSEEN =
  'Calls made in a page that leaves its document by other means than page.goto, reload, goBack or goForward ' +
  'are not seen (the app reloads itself in src/components/shell/useShellKeys.ts and navigates in ' +
  'src/components/CommandPalette.tsx), so "never called" is an upper bound.'

const records = rawRecords(raw)
writeReport(
  folder,
  'Playwright coverage (npm run coverage:ui)',
  [{ title: 'src/ in the Playwright tests (Chromium JS coverage through Vite source maps)', files: srcRows(raw, records), present: srcFiles() }],
  [UNSEEN, ...selfCheck(testFiles('test:ui', args), records)],
)
if (status !== 0) console.error(`\nThe tests failed (exit ${status}); the figures above are from that run.`)
process.exitCode = status
