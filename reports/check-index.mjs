#!/usr/bin/env node
/*
  Verify that reports/index.html matches the files currently in reports/.
  Run after adding or editing a report, or in CI.

  Reports dated from file mtime (uncommitted, untracked, or no git history)
  are listed first; the index is still checked the same way.
*/
import { readFileSync } from 'node:fs'
import {
  INDEX_PATH,
  collectReports,
  mtimeFallbackLines,
  renderIndex,
} from './build-index.mjs'

const entries = collectReports()
const expected = renderIndex(entries)

for (const line of mtimeFallbackLines(entries)) console.log(line)

let current
try {
  current = readFileSync(INDEX_PATH, 'utf8')
} catch {
  console.error('FAIL reports/index.html is missing.')
  console.error('  run: node reports/build-index.mjs')
  process.exit(1)
}

if (current !== expected) {
  console.error('FAIL reports/index.html is stale.')
  console.error('  run: node reports/build-index.mjs')
  process.exit(1)
}

console.log(`OK ${entries.length} reports: index is current.`)
