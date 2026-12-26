// No test run may open the user's real attachment folder: its start sweep
// deletes files. Production code cannot tell a test from the app, so the rule
// is checked in the sources: a test or script that can open a store with the
// default folder has to name SKEIN_ATTACHMENTS_DIR, or a helper that sets it.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { holdAttachmentsDir } from '../tests/helpers/attachments-dir.mjs'
import { attachmentsRoot, defaultAttachmentsRoot } from './attachment-root.mjs'

const APP = path.resolve(import.meta.dirname, '..')
const OPENS =
  /\b(?:createSkeinServer|createSessionsHttp|sessionsPlugin)\b|new AttachmentStore\(\s*\)|vite\.config\.ts|standalone\.mjs|electron\/main\.mjs|\b_electron\b/
const SETS = /SKEIN_ATTACHMENTS_DIR|holdAttachmentsDir\(/
/** Gets its environment from the script that starts it. */
const STARTED_BY = new Map([
  ['scripts/fixture-stub/server-child.mjs', 'scripts/serve-fixture.mjs'],
])
/** Lints `vite.config.ts` by name; runs nothing. */
const NO_SERVER = new Set(['scripts/check-eslint.mjs'])

const read = (file) => fs.readFileSync(path.join(APP, file), 'utf8')

function sources() {
  const found = []
  for (const root of ['server', 'shared', 'src', 'electron', 'tests', 'scripts']) {
    for (const name of fs.readdirSync(path.join(APP, root), { recursive: true, encoding: 'utf8' })) {
      const file = `${root}/${name.replaceAll('\\', '/')}`
      const isTest = /\.test\.(?:mjs|cjs|ts|tsx)$/.test(file) || /^(?:tests|scripts)\//.test(file)
      if (isTest && /\.(?:mjs|cjs|ts|tsx)$/.test(file) && !NO_SERVER.has(file)) found.push(file)
    }
  }
  return found
}

test('every test and script that can open the default store moves it first', () => {
  const opening = sources().filter((file) => OPENS.test(read(file)))
  assert.ok(opening.includes('tests/helpers/ui-harness.mjs'), 'the search still finds the harness')
  const unsafe = opening.filter((file) => !SETS.test(read(STARTED_BY.get(file) ?? file)))
  assert.deepEqual(unsafe, [], 'set SKEIN_ATTACHMENTS_DIR to a temporary folder before the server starts')
})

test('overlapping holders share one folder; the last one restores the variable', (t) => {
  const outer = process.env.SKEIN_ATTACHMENTS_DIR
  t.after(() => {
    if (outer === undefined) delete process.env.SKEIN_ATTACHMENTS_DIR
    else process.env.SKEIN_ATTACHMENTS_DIR = outer
  })
  for (const value of [undefined, path.join(APP, 'no-such-folder')]) {
    if (value === undefined) delete process.env.SKEIN_ATTACHMENTS_DIR
    else process.env.SKEIN_ATTACHMENTS_DIR = value
    const first = holdAttachmentsDir()
    const folder = attachmentsRoot()
    assert.notEqual(folder, defaultAttachmentsRoot())
    assert.notEqual(folder, value)
    const second = holdAttachmentsDir()
    fs.mkdirSync(path.join(folder, 'staging'), { recursive: true })
    first()
    first()
    assert.equal(attachmentsRoot(), folder, 'still held')
    assert.ok(fs.existsSync(folder))
    second()
    assert.equal(process.env.SKEIN_ATTACHMENTS_DIR, value)
    assert.equal(fs.existsSync(folder), false)
  }
})
