// Shared parts of `npm run coverage:unit` and `npm run coverage:ui`: which files
// are production code, how a test script's command is read from package.json,
// and how a report is printed and written under .reports/coverage/<name>/.
import { spawnSync } from 'node:child_process'
import { globSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { APP_DIR, REPORT_DIR } from '../lib-baseline.mjs'

export { APP_DIR }
export const COVERAGE_DIR = path.join(REPORT_DIR, 'coverage')

/** Files under server/ and shared/ that are test code, not production code. */
export const NOT_PRODUCTION = [
  '**/*.test.mjs',
  'server/stub-cli.mjs',
  'server/temp-root.mjs',
  'server/test-http.mjs',
]

/** Folders of src/ that hold stories, mocks and fixtures, not production code. */
const SRC_NOT_PRODUCTION = /^src\/(?:storybook|mock|fixture-kit)\//

const toPosix = (file) => file.split(path.sep).join('/')

/** An app-relative posix path, or null for a file outside the app folder. */
export function appRelative(file) {
  const relative = path.relative(APP_DIR, file)
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null
  return toPosix(relative)
}

function filesUnder(root) {
  return readdirSync(path.join(APP_DIR, root), { recursive: true, encoding: 'utf8' })
    .map((name) => `${root}/${toPosix(name)}`)
    .sort()
}

const helperNames = new Set(NOT_PRODUCTION.filter((pattern) => !pattern.startsWith('*')))

/** Production modules of server/ and shared/. */
export function serverFiles() {
  return [...filesUnder('server'), ...filesUnder('shared')].filter(
    (file) => file.endsWith('.mjs') && !file.endsWith('.test.mjs') && !helperNames.has(file),
  )
}

/** Production TypeScript modules of src/. */
export function srcFiles() {
  return filesUnder('src').filter(
    (file) => /\.tsx?$/.test(file) && !file.endsWith('.d.ts') && !SRC_NOT_PRODUCTION.test(file),
  )
}

/**
 * The flags and file globs of a `node --test …` script in package.json, so that a
 * coverage run with no arguments runs the same files as that script.
 */
export function testCommand(scriptName) {
  const script = JSON.parse(readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).scripts[scriptName]
  const words = (script ?? '').match(/"[^"]*"|\S+/g)?.map((word) => word.replace(/^"(.*)"$/, '$1')) ?? []
  if (words[0] !== 'node' || !words.includes('--test')) {
    throw new Error(`package.json "${scriptName}" must be a "node --test …" command: ${script}`)
  }
  const rest = words.slice(1)
  return { flags: rest.filter((word) => word.startsWith('-')), files: rest.filter((word) => !word.startsWith('-')) }
}

/** The test files a run runs: its arguments, or the script's globs; app-relative posix paths. */
export function testFiles(scriptName, args) {
  const patterns = args.length > 0 ? args : testCommand(scriptName).files
  const files = patterns.flatMap((pattern) => globSync(pattern, { cwd: APP_DIR }))
  return [...new Set(files.map((file) => appRelative(path.resolve(APP_DIR, file))).filter(Boolean))].sort()
}

/**
 * Run `node <flags> <files>` from the app folder with the test output shown, and
 * return its exit status. `files` are the command-line arguments when there are any.
 */
export function runTests({ scriptName, extraFlags, args, env }) {
  const { flags, files } = testCommand(scriptName)
  const chosen = args.length > 0 ? args : files
  console.log(`node ${[...flags, ...extraFlags, ...chosen].join(' ')}`)
  const run = spawnSync(process.execPath, [...flags, ...extraFlags, ...chosen], {
    cwd: APP_DIR,
    env: { ...process.env, ...env },
    stdio: 'inherit',
  })
  if (run.error) throw run.error
  return run.status ?? 1
}

/** An empty folder under .reports/coverage/. */
export function freshFolder(...parts) {
  const folder = path.join(COVERAGE_DIR, ...parts)
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  return folder
}

const percent = (hit, total) => (total === 0 ? '—' : `${((100 * hit) / total).toFixed(1)}%`)
const ratio = ([hit, total]) => `${percent(hit, total)} (${hit}/${total})`.padEnd(20)

export const NOT_CHECKED =
  'A called function or a run line is not a checked one: coverage shows what ran, not what a test asserts.'

/**
 * Text of one layer: the headline (functions never called), the totals, the
 * files never loaded and the per-file table.
 * @param {{ title: string, files: { file: string, lines: number[], functions: number[],
 *   branches?: number[], uncalled: { name: string, line: number }[] }[], present: string[] }} layer
 */
export function layerText({ title, files, present }) {
  const sum = (key) => files.reduce(([h, t], file) => [h + file[key][0], t + file[key][1]], [0, 0])
  const withBranches = files.some((file) => file.branches)
  const uncalled = files.filter((file) => file.uncalled.length > 0)
  const loaded = new Set(files.map((file) => file.file))
  const missing = present.filter((file) => !loaded.has(file))
  const functions = sum('functions')
  const out = [`## ${title}`, '']
  out.push(`Functions never called: ${functions[1] - functions[0]} of ${functions[1]}, in ${uncalled.length} files`)
  for (const file of uncalled) {
    const names = file.uncalled.map(({ name, line }) => `${name}:${line}`).join(' ')
    out.push(`  ${file.file} (${file.functions[0]}/${file.functions[1]}): ${names}`)
  }
  out.push('', 'Totals, over the loaded files:')
  out.push(`  files loaded  ${loaded.size} of ${present.length} production files`)
  out.push(`  lines         ${ratio(sum('lines'))}`)
  if (withBranches) out.push(`  branches      ${ratio(sum('branches'))}`)
  out.push(`  functions     ${ratio(functions)}`)
  out.push('', `Production files never loaded: ${missing.length}`)
  for (const file of missing) out.push(`  ${file}`)
  out.push('', `${'file'.padEnd(56)} ${'lines'.padEnd(20)} ${withBranches ? `${'branches'.padEnd(20)} ` : ''}functions`)
  for (const file of files) {
    const branches = withBranches ? `${ratio(file.branches ?? [0, 0])} ` : ''
    out.push(`${file.file.padEnd(56)} ${ratio(file.lines)} ${branches}${ratio(file.functions)}`)
  }
  return out.join('\n')
}

/**
 * Print the report and write report.txt and summary.json into `folder`.
 * `limits` are sentences shown next to NOT_CHECKED about what the run cannot see.
 */
export function writeReport(folder, heading, layers, limits = []) {
  const caveats = [NOT_CHECKED, ...limits].join('\n')
  const text = [`# ${heading}`, '', caveats, '', ...layers.map(layerText), '', caveats, ''].join('\n')
  writeFileSync(path.join(folder, 'report.txt'), text)
  writeFileSync(path.join(folder, 'summary.json'), JSON.stringify(layers, null, 2) + '\n')
  console.log(`\n${text}`)
  console.log(`Written: ${path.relative(APP_DIR, folder)}${path.sep}report.txt and summary.json`)
}
