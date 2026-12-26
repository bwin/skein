// Selectors defined in two stylesheets (AGENTS.md "CSS": a selector is defined
// in exactly one file; decision 77). Lists every selector that is defined in two
// or more production stylesheets under src/ and fails on a selector or a file
// that is not in baselines/selectors.json. `--update` rewrites the baseline, but
// only while nothing new appeared (it drops entries that were resolved).
//
// What counts as "the same selector":
//  - A selector list is split at its commas, so `.a, .b` in one file and `.b`
//    in another is a clash on `.b`. The order inside a list does not matter.
//  - Whitespace is normalised: runs collapse to one space, and the spaces round
//    `>`, `+` and `~` (outside brackets and parentheses) go. Quotes in attribute
//    selectors are normalised to double quotes. Case and the order of compound
//    parts (`.a.b` against `.b.a`) are NOT normalised.
//  - The at-rule around a rule is NOT part of the identity: `.rail` at the top
//    level of one file and `.rail` inside `@media (max-width: 800px)` in another
//    clash, because that is the "responsive.css restates a component's selector"
//    case of decision 77. Two rules of one selector under different at-rules in
//    ONE file are fine.
//  - Inside `@keyframes` nothing counts (`from`, `to` and percentages repeat).
//  - Two definitions inside one file are not reported here (stylelint's
//    `no-duplicate-selectors` ratchet counts those).
//  - Production stylesheets are every .css under src/ except src/storybook/ and
//    src/mock/.
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import postcss from 'postcss'
import { APP_DIR, UPDATE, done, readBaseline, writeBaseline } from './lib-baseline.mjs'

const NOT_PRODUCTION = new Set(['storybook', 'mock'])

async function* stylesheets(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (dir === path.join(APP_DIR, 'src') && NOT_PRODUCTION.has(entry.name)) continue
      yield* stylesheets(path.join(dir, entry.name))
    } else if (entry.name.endsWith('.css')) {
      yield path.join(dir, entry.name)
    }
  }
}

/** Collapse whitespace and drop the spaces round combinators and commas. */
function normalise(selector) {
  let out = ''
  let depth = 0
  let quote = ''
  const text = selector.replace(/\s+/g, ' ').trim()
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      out += ch === quote ? '"' : ch
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      out += '"'
    } else if (ch === '(' || ch === '[') {
      depth += 1
      out += ch
    } else if (ch === ')' || ch === ']') {
      depth -= 1
      out += ch
    } else if (depth === 0 && (ch === '>' || ch === '+' || ch === '~')) {
      out = out.replace(/ $/, '') + ch
      if (text[i + 1] === ' ') i += 1
    } else {
      out += ch
    }
  }
  return out
}

/** True for a rule inside `@keyframes`, where `from`, `to` and percentages repeat. */
function inKeyframes(rule) {
  for (let node = rule.parent; node && node.type !== 'root'; node = node.parent) {
    if (node.type === 'atrule' && /keyframes$/i.test(node.name)) return true
  }
  return false
}

/** Map each selector defined in two or more files to the sorted list of those files. */
async function measure() {
  const where = new Map()
  for await (const file of stylesheets(path.join(APP_DIR, 'src'))) {
    const rel = path.relative(APP_DIR, file).split(path.sep).join('/')
    const root = postcss.parse(await readFile(file, 'utf8'), { from: rel })
    root.walkRules((rule) => {
      if (inKeyframes(rule)) return
      for (const selector of rule.selectors.map(normalise)) {
        if (!where.has(selector)) where.set(selector, new Set())
        where.get(selector).add(rel)
      }
    })
  }
  const clashes = {}
  for (const [key, files] of [...where].sort(([a], [b]) => a.localeCompare(b))) {
    if (files.size > 1) clashes[key] = [...files].sort()
  }
  return clashes
}

{
  const clashes = await measure()
  const baseline = await readBaseline('selectors.json')
  const failures = []
  if (!baseline) failures.push('missing scripts/baselines/selectors.json: run with --update')
  for (const [key, files] of Object.entries(clashes)) {
    const allowed = baseline?.selectors?.[key]
    if (!allowed) {
      failures.push(`new selector in ${files.length} files: ${key}  (${files.join(', ')})`)
      continue
    }
    for (const file of files.filter((f) => !allowed.includes(f))) {
      failures.push(`selector now also defined in ${file}: ${key}`)
    }
  }
  for (const key of Object.keys(baseline?.selectors ?? {})) {
    if (!clashes[key]) console.log(`  note: resolved, drop from baseline (--update): ${key}`)
  }
  console.log(`selectors in two stylesheets: ${Object.keys(clashes).length} (baseline ${Object.keys(baseline?.selectors ?? {}).length})`)
  if (UPDATE && (!baseline || failures.length === 0)) {
    await writeBaseline('selectors.json', { selectors: clashes })
    console.log('  baseline written: scripts/baselines/selectors.json')
    done('selectors in two stylesheets', [])
  } else {
    done('selectors in two stylesheets', failures)
  }
}
