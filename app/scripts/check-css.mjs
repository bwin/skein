// Stylelint ratchet: counts per kind and file, compared with
// baselines/stylelint.json (`ratchetPerFile`). A version name or an unparsable
// file always fails. `--update` lowers the baseline.
//
// What is counted: hex colours in any declaration that is not a custom property,
// whole-number `z-index` values, a selector repeated in one file, and version
// names (`v08`, `btn10`) in class and custom property names. Other colour
// notations (`rgb()`, names), spacing, radii, font sizes, durations and focus
// rings are not looked at.
import path from 'node:path'
import stylelint from 'stylelint'
import { APP_DIR, ratchetPerFile } from './lib-baseline.mjs'

// Version names: `is-v08`, `--btn10-fg`, `--v07-ease` style segments.
const VERSION_NAME = '^(?!.*(?:^|-)(?:v\\d{2}|btn\\d{2})(?:-|$)).*$'
const RAW_HEX = /#[0-9a-fA-F]{3,8}\b/
const NOT_A_CUSTOM_PROPERTY = '/^(?!--).*/'

const config = {
  rules: {
    // Raw colours outside token (custom property) definitions.
    'declaration-property-value-disallowed-list': [
      {
        [NOT_A_CUSTOM_PROPERTY]: [RAW_HEX],
        'z-index': ['/^-?\\d+$/'],
      },
    ],
    'no-duplicate-selectors': true,
    'selector-class-pattern': [
      VERSION_NAME,
      { resolveNestedSelectors: false, message: 'version name in class' },
    ],
    'custom-property-pattern': [
      VERSION_NAME,
      { message: 'version name in custom property' },
    ],
  },
}

// stylelint reports one rule name for hex and z-index; split them by message.
function classify(warning) {
  if (warning.rule === 'CssSyntaxError' || !warning.rule) return 'css-syntax-error'
  if (warning.rule === 'declaration-property-value-disallowed-list') {
    return /z-index/.test(warning.text) ? 'raw-z-index' : 'raw-hex-colour'
  }
  if (warning.rule === 'no-duplicate-selectors') return 'duplicate-selector'
  return 'version-name'
}

const result = await stylelint.lint({
  cwd: APP_DIR,
  files: ['src/**/*.css'],
  config,
  allowEmptyInput: true,
})

const findings = result.results.flatMap(({ source, warnings }) => {
  const file = path.relative(APP_DIR, source).split(path.sep).join('/')
  return warnings.map((warning) => ({ rule: classify(warning), file, line: warning.line, text: warning.text }))
})
await ratchetPerFile({
  label: 'css ratchet',
  file: 'stylelint.json',
  findings,
  never: ['version-name', 'css-syntax-error'],
})
