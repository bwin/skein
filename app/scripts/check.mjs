// `npm run check`: every static check, in order, with a summary. A failing
// step does not stop the later ones. Exit code is non-zero if any step failed.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { APP_DIR } from './lib-baseline.mjs'

const node = process.execPath

// The unit-test step runs the same arguments as `npm test`: they are read from the
// "test" script in package.json (`node --test "<glob>" ...`), so there is one copy.
function unitTestArgs() {
  const script = JSON.parse(readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).scripts.test
  const m = /^node\s+(.*)$/.exec(script)
  if (!m) throw new Error(`package.json "test" script must start with "node": ${script}`)
  return [...m[1].matchAll(/"([^"]*)"|(\S+)/g)].map((x) => x[1] ?? x[2])
}
const bin = (...p) => path.join(APP_DIR, 'node_modules', ...p)
const steps = [
  ['typecheck (client)', [bin('typescript', 'bin', 'tsc'), '--noEmit']],
  ['eslint and maintainability rules', [path.join(APP_DIR, 'scripts', 'check-eslint.mjs')]],
  ['unit tests', unitTestArgs()],
  ['server typecheck ceiling', [path.join(APP_DIR, 'scripts', 'check-server-types.mjs')]],
  ['css ratchet', [path.join(APP_DIR, 'scripts', 'check-css.mjs')]],
  ['selectors in two stylesheets', [path.join(APP_DIR, 'scripts', 'check-selectors.mjs')]],
  ['storybook coverage', [path.join(APP_DIR, 'scripts', 'check-coverage.mjs')]],
  ['duplication', [path.join(APP_DIR, 'scripts', 'report-duplication.mjs')]],
  ['size ratchet', [path.join(APP_DIR, 'scripts', 'check-size.mjs')]],
]

const results = []
for (const [name, args] of steps) {
  console.log(`\n=== ${name} ===`)
  const started = Date.now()
  const run = spawnSync(node, args, { cwd: APP_DIR, stdio: 'inherit' })
  results.push([name, run.status === 0, ((Date.now() - started) / 1000).toFixed(1)])
}

console.log('\n=== summary ===')
for (const [name, ok, seconds] of results) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name} (${seconds}s)`)
}
if (results.some(([, ok]) => !ok)) {
  console.error('\nnpm run check FAILED')
  process.exit(1)
}
console.log('\nnpm run check passed')
