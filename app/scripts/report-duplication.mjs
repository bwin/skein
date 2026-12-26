// Duplication check (jscpd, shared settings in .jscpd.json). Each folder is
// measured on its own and fails when its share of duplicated lines is above its
// threshold in baselines/jscpd.json; a threshold is the level reached and only
// goes down (`--update` lowers it). Full reports: .reports/jscpd/<folder>/.
//
// What counts where:
//  - `*.test.mjs` files, wherever they are, belong to `tests`, with everything in
//    tests/. The other folders are measured without their test files.
//  - A clone is at least 5 lines and 50 tokens. A copy in another folder (src/ and
//    server/, say), or in another language, is not seen.
//
// Covering a new folder: add it to ROOTS, then run once with `--seed <folder>`.
// That records its present level as its threshold and touches no other folder. It
// refuses for a folder the baseline already has.
import { spawnSync } from 'node:child_process'
import { readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { APP_DIR, SEED, UPDATE, done, readBaseline, seedRefusal, writeBaseline } from './lib-baseline.mjs'

// jscpd arguments per folder, on top of .jscpd.json (which leaves out *.test.mjs).
const ROOTS = {
  src: ['src'],
  server: ['server'],
  shared: ['shared'],
  electron: ['electron'],
  scripts: ['scripts'],
  tests: [
    ...['tests', 'src', 'server', 'shared', 'electron', 'scripts'],
    ...['--pattern', '{tests/**,**/*.test.mjs}', '--ignore', '**/node_modules/**'],
  ],
}

async function measure(root) {
  const output = path.join('.reports', 'jscpd', root)
  const file = path.join(APP_DIR, output, 'jscpd-report.json')
  await rm(file, { force: true }) // never read the report of an earlier run
  const run = spawnSync(
    process.execPath,
    [path.join(APP_DIR, 'node_modules', 'jscpd', 'run-jscpd.js'), ...ROOTS[root], '--absolute', '--output', output],
    { cwd: APP_DIR, encoding: 'utf8' },
  )
  try {
    if (run.status !== 0) throw new Error(`exit ${run.status}`)
    return JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    console.error(run.stdout, run.stderr)
    console.error(`FAIL duplication (jscpd did not report on ${root}: ${error.message})`)
    process.exit(1)
  }
}

const entry = ({ percentage, clones, duplicatedLines, lines }, was) => {
  const now = Math.round(percentage * 100) / 100
  return { percentage: now, threshold: Math.min(was ?? now, now), clones, duplicatedLines, lines }
}
const place = ({ name, start }) => {
  const full = name.replace(/^\\\\\?\\/, '') // jscpd writes Windows paths with a \\?\ prefix
  return `${path.relative(APP_DIR, full).split(path.sep).join('/')}:${start}`
}

const roots = Object.keys(ROOTS)
const measured = {}
const clones = {}
for (const root of roots) {
  const report = await measure(root)
  measured[root] = report.statistics.total
  clones[root] = report.duplicates.map((d) => `${place(d.firstFile)} = ${place(d.secondFile)} (${d.lines} lines)`)
}

let baseline = await readBaseline('jscpd.json')
const failures = []
const write = async (entries) => {
  await writeBaseline('jscpd.json', { mode: 'enforced', roots: entries })
  console.log('  baseline written: scripts/baselines/jscpd.json')
}
if (SEED !== null) {
  const refusal = seedRefusal(roots, Object.keys(baseline?.roots ?? {}))
  if (refusal) failures.push(refusal)
  else {
    await write({ ...baseline?.roots, [SEED]: entry(measured[SEED]) })
    baseline = await readBaseline('jscpd.json')
  }
}
if (!baseline) failures.push('missing scripts/baselines/jscpd.json: run with --update')
for (const root of roots) {
  const { percentage, duplicatedLines, lines, sources } = measured[root]
  const now = Math.round(percentage * 100) / 100
  const threshold = baseline?.roots?.[root]?.threshold
  console.log(
    `duplication in ${root}: ${now}% of lines (${duplicatedLines} of ${lines}), ` +
      `${measured[root].clones} clones, ${sources} files; threshold ${threshold ?? 'none'}`,
  )
  if (!baseline) continue
  if (threshold === undefined) failures.push(`${root}/ has no baseline yet: run once with --seed ${root}`)
  else if (now > threshold) {
    failures.push(`${root}: duplication ${now}% is above the threshold ${threshold}%; the clones (new ones are not marked):`)
    failures.push(...clones[root].slice(0, 10).map((clone) => `  ${clone}`))
    if (clones[root].length > 10) failures.push(`  … ${clones[root].length} in all, see .reports/jscpd/${root}/`)
  } else if (now < threshold) console.log('  note: below the threshold; run with --update to lower it')
}
if (UPDATE && (!baseline || failures.length === 0)) {
  await write(Object.fromEntries(roots.map((root) => [root, entry(measured[root], baseline?.roots[root].threshold)])))
  done('duplication', [])
} else {
  done('duplication', failures)
}
