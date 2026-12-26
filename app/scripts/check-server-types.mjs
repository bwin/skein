// Server typecheck ceiling (decision 31): tsconfig.server.json type-checks
// server/ and shared/ as JavaScript, non-strict. The error count of each file may
// only go down (`ratchetPerFile`). `--update` lowers the baseline.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { APP_DIR, ratchetPerFile } from './lib-baseline.mjs'

const tsc = path.join(APP_DIR, 'node_modules', 'typescript', 'bin', 'tsc')
const run = spawnSync(
  process.execPath,
  [tsc, '-p', 'tsconfig.server.json', '--pretty', 'false'],
  { cwd: APP_DIR, encoding: 'utf8' },
)
const lines = `${run.stdout}${run.stderr}`.split('\n')
const errors = lines.filter((line) => /error TS\d+/.test(line))
if (run.status !== 0 && errors.length === 0) {
  console.error(lines.join('\n'))
  console.error('FAIL server typecheck (tsc did not run)')
  process.exit(1)
}
const findings = errors.map((text) => {
  const at = /^(.+?)\((\d+),\d+\): (.*)$/.exec(text.trim())
  // An error without a file is about the configuration, not about today's code.
  if (!at) return { rule: 'tsc-config-error', file: 'tsconfig.server.json', line: 1, text }
  return { rule: 'tsc-errors', file: at[1], line: Number(at[2]), text: at[3] }
})
await ratchetPerFile({
  label: 'server typecheck',
  file: 'server-types.json',
  findings,
  never: ['tsc-config-error'],
})
