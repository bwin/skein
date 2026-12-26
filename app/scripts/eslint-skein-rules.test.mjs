// The local ESLint plugin "skein" (scripts/eslint-skein-rules.mjs), run on
// source strings with ESLint's own Linter in this process. The module only
// defines rules and reads no file, so it is safe to import. Every rule gets
// samples it must report and near misses it must leave alone; a near miss must
// produce no message at all, so a parse error cannot pass as "nothing found".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Linter } from 'eslint'
import tseslint from 'typescript-eslint'
import skein from './eslint-skein-rules.mjs'

const FILE = 'src/components/Sample.tsx'
const config = [
  {
    files: ['**/*.tsx'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { skein },
    rules: Object.fromEntries(Object.keys(skein.rules).map((id) => [`skein/${id}`, 'error'])),
  },
]
const lint = (code) => new Linter().verify(code, config, { filename: FILE })

/** Per rule: samples it reports (each exactly once) and near misses it does not. */
const SAMPLES = {
  'no-status-record': {
    bad: ['type T = Record<SessionStatus, string>', 'type M = { [K in TaskStatus]: string }'],
    good: ['type T = Record<string, SessionStatus>', 'type M = { [K in Tone]: string }'],
  },
  'no-inline-number-format': {
    bad: ['const s = n.toFixed(1)', 'const s = d.toLocaleString()', "const f = new Intl.NumberFormat('en')", "const f = Intl.DateTimeFormat('en')"],
    good: ['const s = formatCount(n)', 'const s = n.toString()', 'const l = new Intl.Locale("en")'],
  },
  'no-inline-svg': {
    bad: ['const icon = <svg viewBox="0 0 1 1" />'],
    good: ['const icon = <Svg />', 'const icon = <span className="svg" />'],
  },
  'no-document-overlay-listener': {
    bad: ["document.addEventListener('pointerdown', close)", "document.addEventListener('keydown', close)"],
    good: ["document.addEventListener('visibilitychange', close)", "window.addEventListener('pointerdown', close)"],
  },
  'no-window-key-listener': {
    bad: ["window.addEventListener('keydown', onKey)", "window.addEventListener('keyup', onKey)"],
    good: ["window.addEventListener('resize', onResize)", "panel.addEventListener('keydown', onKey)"],
  },
  'no-direct-storage': {
    bad: ["localStorage.getItem('a')", "sessionStorage.setItem('a', 'b')"],
    good: ["storage.getItem('a')", "readStored('localStorageKey')"],
  },
  'no-identity-prop': {
    bad: [
      'interface RowProps { isDraft: boolean }',
      'type RowProps = { kind: string }',
      'function Row({ mode }: { mode: string }) { return mode }',
    ],
    good: ['interface RowProps { canStop: boolean }', 'interface RowState { mode: string }', 'type RowProps = { variantName: string }'],
  },
  'no-override-prop': {
    bad: ['type CardProps = { textOverride?: string }', 'const card = <Card labelOverride="x" />'],
    good: ['type CardProps = { text?: string }', 'const card = <Card override="x" />'],
  },
  'no-test-mode-url': {
    bad: ["const on = params.get('storybook')", "const on = params.has('mock')"],
    good: ["const id = params.get('session')", "const on = params.get('mocked')"],
  },
  'no-native-title': {
    bad: ['const tip = <span title="x" />', "el.title = 'x'", "el.setAttribute('title', 'x')"],
    good: ['const tip = <Tooltip title="x" />', "document.title = 'x'", "el.setAttribute('aria-label', 'x')"],
  },
}

test('every rule of the plugin has samples', () => {
  assert.deepEqual(Object.keys(SAMPLES).sort(), Object.keys(skein.rules).sort())
})

for (const [rule, { bad, good }] of Object.entries(SAMPLES)) {
  test(`${rule} reports each of its samples once`, () => {
    for (const code of bad) {
      const found = lint(code).map((message) => message.ruleId)
      assert.deepEqual(found, [`skein/${rule}`], code)
    }
  })

  test(`${rule} leaves its near misses alone`, () => {
    for (const code of good) assert.deepEqual(lint(code), [], code)
  })
}
