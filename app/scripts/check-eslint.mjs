// ESLint with two ratchets, both per rule and file (`ratchetPerFile`). Errors fail.
// Rules that fire on today's code are warnings (see eslint.config.mjs), counted
// against baselines/eslint.json. The maintainability rules
// (scripts/eslint-skein-rules.mjs) are errors; the ones that fire on today's code
// are tolerated by baselines/lint-rules.json. `--update` lowers the baselines.
import path from 'node:path'
import { ESLint } from 'eslint'
import { APP_DIR, ratchetPerFile } from './lib-baseline.mjs'

const eslint = new ESLint({ cwd: APP_DIR, errorOnUnmatchedPattern: false })
const results = await eslint.lintFiles([
  'src',
  'server',
  'shared',
  'electron',
  'scripts',
  'tests',
  'vite.config.ts',
  'eslint.config.mjs',
])
const general = []
const skein = []
for (const result of results) {
  const file = path.relative(APP_DIR, result.filePath).split(path.sep).join('/')
  for (const { ruleId, severity, line, message } of result.messages) {
    if (ruleId?.startsWith('skein/')) skein.push({ rule: ruleId, file, line, text: message })
    else if (severity === 2) general.push({ rule: 'errors', file, line, text: `${ruleId}: ${message}` })
    else general.push({ rule: ruleId ?? 'unknown', file, line, text: message })
  }
}
await ratchetPerFile({ label: 'eslint', file: 'eslint.json', findings: general, never: ['errors'] })
await ratchetPerFile({ label: 'maintainability rules', file: 'lint-rules.json', findings: skein })
