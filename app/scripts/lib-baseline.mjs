// Shared helpers for the ratchet checks. A baseline is a JSON file under
// scripts/baselines/. A check passes when every measured number is equal to or
// lower than its baseline; `--update` rewrites a baseline, but only downwards.
//
// `--seed <folder>` (check-size, report-duplication) records a folder that those
// checks newly cover: once, for that folder only, and never for a folder the
// baseline already lists. Add the folder to the script's list first.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

export const APP_DIR = fileURLToPath(new URL('..', import.meta.url))
export const BASELINE_DIR = path.join(APP_DIR, 'scripts', 'baselines')
export const REPORT_DIR = path.join(APP_DIR, '.reports')
export const UPDATE = process.argv.includes('--update')
const seedAt = process.argv.indexOf('--seed')
/** The folder named after `--seed`, '' when the name is missing, null without the flag. */
export const SEED = seedAt === -1 ? null : (process.argv[seedAt + 1] ?? '')

export async function readBaseline(name) {
  try {
    return JSON.parse(await readFile(path.join(BASELINE_DIR, name), 'utf8'))
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

export async function writeBaseline(name, value) {
  await mkdir(BASELINE_DIR, { recursive: true })
  await writeFile(
    path.join(BASELINE_DIR, name),
    JSON.stringify(value, null, 2) + '\n',
  )
}

/**
 * Why `--seed <folder>` is refused, or null when it may go ahead.
 * @param {string[]} roots Folders the check measures.
 * @param {string[]} covered Folders the baseline already has.
 */
export function seedRefusal(roots, covered) {
  if (UPDATE) return '--seed and --update do not go together'
  if (!roots.includes(SEED)) return `--seed "${SEED}": not a folder of this check (${roots.join(', ')})`
  if (covered.includes(SEED)) return `--seed ${SEED}: the folder already has a baseline; it only goes down (--update)`
  return null
}

export function done(label, failures) {
  if (failures.length === 0) {
    console.log(`PASS ${label}`)
    return
  }
  console.error(`FAIL ${label}`)
  for (const line of failures) console.error(`  ${line}`)
  process.exitCode = 1
}

const sortKeys = (map) =>
  Object.fromEntries(Object.entries(map).sort(([a], [b]) => a.localeCompare(b)))

/**
 * Ratchet findings per rule and file against baselines/<file>, which holds
 * `{ rules: { rule: { file: count } } }`. A file may not exceed its count and a
 * file that is not listed may have none, so a new finding is never hidden by one
 * removed elsewhere. The rules in `never` have no baseline: one finding fails.
 * `--update` rewrites the baseline when nothing rose (or when none exists yet).
 * @param {{ label: string, file: string, never?: string[],
 *   findings: { rule: string, file: string, line: number, text?: string }[] }} options
 */
export async function ratchetPerFile({ label, file, findings, never = [] }) {
  const baseline = await readBaseline(file)
  const allowedFor = (rule, name) => (never.includes(rule) ? 0 : (baseline?.rules?.[rule]?.[name] ?? 0))
  const found = {}
  for (const finding of findings) ((found[finding.rule] ??= {})[finding.file] ??= []).push(finding)

  const measured = {}
  const forbidden = []
  const risen = []
  for (const [rule, files] of Object.entries(sortKeys(found))) {
    const total = Object.values(files).reduce((sum, list) => sum + list.length, 0)
    console.log(`  ${rule}: ${total} in ${Object.keys(files).length} file(s)`)
    measured[rule] = sortKeys(Object.fromEntries(Object.entries(files).map(([name, list]) => [name, list.length])))
    for (const [name, list] of Object.entries(files)) {
      const allowed = allowedFor(rule, name)
      if (list.length <= allowed) continue
      const at = list.slice(0, 10).map((finding) => finding.line).join(', ')
      const texts = [...new Set(list.map((finding) => finding.text).filter(Boolean))].slice(0, 3)
      ;(never.includes(rule) ? forbidden : risen).push(
        `${rule}: ${name} has ${list.length} (baseline ${allowed}), at line ${at}${list.length > 10 ? ', …' : ''}. ${texts.join(' | ')}`.trim(),
      )
    }
  }
  for (const [rule, files] of Object.entries(baseline?.rules ?? {})) {
    for (const [name, allowed] of Object.entries(files)) {
      const now = measured[rule]?.[name] ?? 0
      if (now < allowed) console.log(`  note: ${rule} ${name} is down to ${now} (baseline ${allowed}); run with --update`)
    }
  }
  console.log(`${label}: ${findings.length} finding(s)`)

  if (UPDATE && forbidden.length === 0 && (!baseline || risen.length === 0)) {
    await writeBaseline(file, { rules: measured })
    console.log(`  baseline written: scripts/baselines/${file}`)
    done(label, [])
    return
  }
  const rest = baseline ? risen : [`missing scripts/baselines/${file}: run with --update`]
  done(label, [...forbidden, ...rest])
}
