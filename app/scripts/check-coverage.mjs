// Storybook coverage check (AGENTS.md "Mocks mount production components"):
// every .ts, .tsx and .css file under src/components/ has a row in the storybook
// coverage table (`COVERAGE` in src/storybook/stories/index.ts), with a status
// (story, parent or excluded) and a reason, and when it names a story, one that
// exists (parent rows name theirs in the note). Fails on
//  - a file without a row that is not listed in baselines/coverage.json,
//  - a row whose file is gone (it resolves under src/components/, src/ or
//    src/styles/, the three folders the existing rows are written against),
//  - a row without a status from the list, without a note, or naming a story id
//    that no story defines, and a file with two rows.
// The table is read by loading src/storybook/stories/index.ts through the same
// throwaway Vite server as the unit tests (tests/helpers/load-ts.mjs), so it is
// the table the Storybook shows, not a copy parsed from the source. `--update`
// rewrites the baseline, but only while nothing new is missing.
import { readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { APP_DIR, UPDATE, done, readBaseline, writeBaseline } from './lib-baseline.mjs'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const COMPONENTS = path.join(APP_DIR, 'src', 'components')
const ROW_ROOTS = [COMPONENTS, path.join(APP_DIR, 'src'), path.join(APP_DIR, 'src', 'styles')]
const STATUSES = new Set(['story', 'parent', 'excluded'])

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else if (/\.(?:ts|tsx|css)$/.test(entry.name)) yield full
  }
}

const { COVERAGE: rows, STORIES } = await loadTs(
  path.join(APP_DIR, 'src', 'storybook', 'stories', 'index.ts'),
)
const storyIds = new Set(STORIES.map((story) => story.id))

const failures = []
const rowFiles = new Set()
for (const row of rows) {
  const label = `row "${row.file}"`
  if (!row.file) {
    failures.push('a coverage row has no file')
    continue
  }
  if (rowFiles.has(row.file)) failures.push(`${label} appears twice`)
  rowFiles.add(row.file)
  if (!ROW_ROOTS.some((root) => existsSync(path.join(root, row.file)))) {
    failures.push(`${label}: the file is gone (looked in src/components, src, src/styles)`)
  }
  if (!STATUSES.has(row.status)) failures.push(`${label}: status "${row.status}" is not story, parent or excluded`)
  if (!row.note?.trim()) failures.push(`${label}: no note (the reason)`)
  if (row.story !== undefined && !storyIds.has(row.story)) {
    failures.push(`${label}: story "${row.story}" is not defined by any story`)
  }
}

const files = []
for await (const full of walk(COMPONENTS)) {
  files.push(path.relative(COMPONENTS, full).split(path.sep).join('/'))
}
const missing = files.filter((file) => !rowFiles.has(file)).sort()
const baseline = await readBaseline('coverage.json')
if (!baseline) failures.push('missing scripts/baselines/coverage.json: run with --update')
const allowed = new Set(baseline?.withoutRow ?? [])
for (const file of missing) {
  if (!allowed.has(file)) failures.push(`src/components/${file} has no coverage row (add one to a story file)`)
}
for (const file of allowed) {
  if (!missing.includes(file)) console.log(`  note: ${file} has a row now, drop it from the baseline (--update)`)
}
console.log(
  `coverage: ${files.length} files under src/components, ${rows.length} rows, ` +
    `${missing.length} without a row (baseline ${allowed.size})`,
)
if (UPDATE && (!baseline || failures.length === 0)) {
  await writeBaseline('coverage.json', { withoutRow: missing })
  console.log('  baseline written: scripts/baselines/coverage.json')
  done('storybook coverage', [])
} else {
  done('storybook coverage', failures)
}
