// ESLint (flat config). Lint rules only: no formatting rules, no Prettier (C10).
//
// Rules that fire on today's code are set to "warn" and counted by
// scripts/check-eslint.mjs against scripts/baselines/eslint.json: the warning
// count may only go down. Errors always fail.
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import skein from './scripts/eslint-skein-rules.mjs'

const ratchet = 'warn'

// Maintainability rules (AGENTS.md). Each is an error; today's violations are
// listed per file in scripts/baselines/lint-rules.json and tolerated by
// scripts/check-eslint.mjs, never by a comment or an override here.
const SRC = ['src/**/*.{ts,tsx}']
const skeinScopes = [
  { rules: ['no-status-record'], files: SRC, ignores: ['src/status.ts'] },
  { rules: ['no-inline-number-format'], files: ['src/components/**/*.{ts,tsx}'] },
  {
    rules: ['no-inline-svg'],
    files: SRC,
    // The approved exceptions: the context ring and the loader mark.
    ignores: [
      'src/components/ui/icons.tsx',
      'src/components/ContextStatus.tsx',
      'src/components/SessionLoader.tsx',
    ],
  },
  {
    rules: ['no-document-overlay-listener'],
    files: ['src/components/**/*.{ts,tsx}'],
    ignores: ['src/components/ui/**'],
  },
  { rules: ['no-window-key-listener'], files: SRC, ignores: ['src/hotkeys.ts'] },
  { rules: ['no-direct-storage'], files: SRC, ignores: ['src/storage.ts'] },
  { rules: ['no-identity-prop'], files: SRC, ignores: ['src/components/ui/**'] },
  { rules: ['no-override-prop'], files: SRC },
  { rules: ['no-test-mode-url'], files: SRC, ignores: ['src/main.tsx'] },
  { rules: ['no-native-title'], files: SRC },
]

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      '.reports/**',
      '.visual-baseline/**',
      'public/**',
    ],
  },
  js.configs.recommended,
  {
    rules: {
      'no-useless-assignment': ratchet,
      'preserve-caught-error': ratchet,
      'no-control-regex': ratchet,
      'no-constant-binary-expression': ratchet,
      'no-unused-vars': ratchet,
    },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'vite.config.ts'],
    extends: [tseslint.configs.recommended],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-unused-vars': ratchet,
    },
  },
  {
    files: [
      'server/**/*.mjs',
      'shared/**/*.mjs',
      'electron/**/*.{mjs,cjs}',
      'scripts/**/*.mjs',
      'src/**/*.test.mjs',
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Playwright tests pass functions to page.evaluate(), which run in the browser.
    files: ['tests/**/*.mjs', 'src/**/*.test.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['electron/**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  ...skeinScopes.map(({ rules, files, ignores }) => ({
    files,
    ...(ignores ? { ignores } : {}),
    plugins: { skein },
    rules: Object.fromEntries(rules.map((id) => [`skein/${id}`, 'error'])),
  })),
)
