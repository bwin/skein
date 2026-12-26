// The lasting attachment store on disk: restart, staging, binding to a session,
// broken and foreign files, expiry, and two servers on one folder. Every test
// has its own temporary folder; two stores on it stand for two servers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { AttachmentStore, buildAttachmentContent } from './attachments.mjs'
import { attachmentsRoot, defaultAttachmentsRoot, readRuleArgs } from './attachment-root.mjs'
import { PNG } from './test-http.mjs'

const A = 'a0b1c2d3-0000-4000-8000-00000000000a'
const B = 'a0b1c2d3-0000-4000-8000-00000000000b'
const DAY = 24 * 60 * 60 * 1000

function folder(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'skein-store-test-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return path.join(dir, 'attachments')
}

/** One server's store. Waits for its start sweep, so tests do not race it. */
async function open(t, root) {
  const store = new AttachmentStore({ root })
  t.after(() => store.close())
  await store.sweeping
  return store
}

const put = (store, text = 'hello', filename = 'note.txt', mime = 'text/plain') =>
  store.add(Readable.from([Buffer.from(text)]), { mime, filename })

const recordOf = (entry) => path.join(path.dirname(entry.path), 'record.json')
const age = (file, ms) => {
  const when = new Date(Date.now() - ms)
  fs.utimesSync(file, when, when)
}
const unusedFor = (file) => Date.now() - fs.statSync(file).mtimeMs
const ids = async (store, list) => (await store.lookup(list)).map((item) => item.id)
/** Refused with this status, and this code when one is given. */
const refusal = (status, code) => (/** @type {any} */ error) =>
  error.statusCode === status && (code === undefined || error.code === code)

test('an upload survives a restart with all that is known about it', async (t) => {
  const root = folder(t)
  const first = await open(t, root)
  const file = await put(first)
  const image = await first.add(Readable.from([PNG]), { mime: 'image/png', filename: 'p.png' })
  age(recordOf(file), 3 * DAY)
  first.close()
  // Files outlive the server (decision 67).
  assert.equal(fs.readFileSync(file.path, 'utf8'), 'hello')

  const second = await open(t, root)
  assert.ok(unusedFor(recordOf(file)) > 2 * DAY, 'last use survives; a restart is no use')
  assert.deepEqual(await second.lookup([image.id, randomUUID(), file.id, '../x', 7, file.id]), [
    { id: image.id, name: 'p.png', mime: 'image/png', size: 12, kind: 'image', sessionId: null },
    { id: file.id, name: 'note.txt', mime: 'text/plain', size: 5, kind: 'file', sessionId: null },
  ])
  assert.ok(unusedFor(recordOf(file)) < DAY, 'a lookup is a use')
})

test('a first send binds the file to its session; another session is refused', async (t) => {
  const store = await open(t, folder(t))
  const entry = await put(store)
  assert.ok(entry.path.includes(`${path.sep}staging${path.sep}`))

  const { blocks, claim } = await buildAttachmentContent(store, [entry.id], A)
  const expected = path.join(store.root, 'sessions', A, entry.id, `${entry.id}.txt`)
  assert.deepEqual(blocks, [{ type: 'text', text: `[Attached file: note.txt at ${expected}]` }])
  assert.equal(fs.existsSync(expected), false, 'nothing moves before the claim')
  await claim()
  assert.equal(fs.readFileSync(expected, 'utf8'), 'hello')
  assert.equal(fs.existsSync(entry.path), false)

  // The same session may send it again, with the same path.
  const again = await buildAttachmentContent(store, [entry.id], A)
  assert.deepEqual(again.blocks, blocks)
  await again.claim()

  await assert.rejects(
    buildAttachmentContent(store, [entry.id], B),
    refusal(409, 'attachment_other_session'),
  )
  assert.equal((await store.lookup([entry.id]))[0].sessionId, A)
})

test('two servers sending one file to two sessions: exactly one gets it', async (t) => {
  const root = folder(t)
  const [one, two] = [await open(t, root), await open(t, root)]
  for (let round = 0; round < 10; round += 1) {
    const entry = await put(one)
    const [a, b] = await Promise.all([
      buildAttachmentContent(one, [entry.id], A),
      buildAttachmentContent(two, [entry.id], B),
    ])
    const results = await Promise.allSettled([a.claim(), b.claim()])
    assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected'])
    const owner = results[0].status === 'fulfilled' ? A : B
    assert.equal((await two.lookup([entry.id]))[0].sessionId, owner)
  }
})

test('releasing a claim puts back only what this send moved', async (t) => {
  const store = await open(t, folder(t))
  const sent = await put(store, 'sent')
  const fresh = await put(store, 'fresh')
  await (await buildAttachmentContent(store, [sent.id], A)).claim()

  const second = await buildAttachmentContent(store, [sent.id, fresh.id], A)
  await second.claim()
  await second.release()
  const known = await store.lookup([sent.id, fresh.id])
  assert.deepEqual(known.map((item) => item.sessionId), [A, null])
  // The released file may now go to another session.
  await (await buildAttachmentContent(store, [fresh.id], B)).claim()
})

test('a claim that fails half-way leaves the other files unsent', async (t) => {
  const store = await open(t, folder(t))
  const one = await put(store, 'one')
  const two = await put(store, 'two')
  const send = await buildAttachmentContent(store, [one.id, two.id], A)
  await store.remove(two.id)
  await assert.rejects(send.claim(), refusal(400, 'attachment_unknown'))
  assert.equal((await store.lookup([one.id]))[0].sessionId, null)
})

test('a session id that is not a UUID gets no file and no rule', async (t) => {
  const store = await open(t, folder(t))
  const entry = await put(store)
  for (const id of ['abc', '..', `${A}/..`, A.toUpperCase(), '', undefined]) {
    await assert.rejects(buildAttachmentContent(store, [entry.id], id), refusal(400))
    assert.deepEqual(store.readRuleArgs(id), [])
  }
  assert.equal((await store.lookup([entry.id]))[0].sessionId, null)
})

test('broken and foreign files are ignored, also when they name another path', async (t) => {
  const root = folder(t)
  const store = await open(t, root)
  const good = await put(store)
  const secret = path.join(path.dirname(root), 'secret.txt')
  fs.writeFileSync(secret, 'hello')
  const staging = path.join(root, 'staging')

  const broken = async (change) => {
    const entry = await put(store)
    change(recordOf(entry), entry)
    return entry.id
  }
  const rewrite = (patch) => (file) =>
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), ...patch }))
  const bad = [
    await broken((file) => fs.writeFileSync(file, '{"id":')),
    await broken((file) => fs.writeFileSync(file, '')),
    await broken((file) => fs.writeFileSync(file, 'null')),
    await broken((file) => fs.rmSync(file)),
    await broken((_file, entry) => fs.rmSync(entry.path)),
    await broken((_file, entry) => fs.writeFileSync(entry.path, 'cut')),
    await broken(rewrite({ id: good.id })),
    await broken(rewrite({ name: '../../secret.txt' })),
    await broken(rewrite({ kind: 'image' })),
    await broken(rewrite({ size: -1 })),
  ]
  // A folder that points out of the store is not followed.
  const linked = randomUUID()
  const away = path.join(path.dirname(root), 'away')
  fs.cpSync(path.dirname(good.path), away, { recursive: true })
  fs.symlinkSync(away, path.join(staging, linked), 'junction')
  fs.writeFileSync(path.join(staging, 'foreign.txt'), 'x')
  fs.writeFileSync(path.join(staging, randomUUID()), 'x')

  // A path in a record changes nothing: the place follows from the id.
  const extra = await put(store)
  rewrite({ path: secret, ext: '/../../../secret.txt' })(recordOf(extra))

  assert.deepEqual(await ids(store, [...bad, linked, extra.id, good.id]), [extra.id, good.id])
  const { blocks } = await buildAttachmentContent(store, [extra.id], A)
  assert.ok(!JSON.stringify(blocks).includes('secret'))
  await store.sweep()
  assert.ok(fs.existsSync(path.join(staging, 'foreign.txt')), 'foreign files are left alone')
  assert.ok(fs.existsSync(path.join(away, 'record.json')))
})

test('30 days without use delete a file, sent or not; a use keeps it', async (t) => {
  const root = folder(t)
  const store = await open(t, root)
  const [old, oldSent, young, youngSent, looked] = [
    await put(store), await put(store), await put(store), await put(store), await put(store),
  ]
  const image = await store.add(Readable.from([PNG]), { mime: 'image/png', filename: 'p.png' })
  await (await buildAttachmentContent(store, [oldSent.id], A)).claim()
  await (await buildAttachmentContent(store, [youngSent.id], B)).claim()
  const inSession = (entry, id) => path.join(root, 'sessions', id, entry.id, 'record.json')
  age(recordOf(old), 31 * DAY)
  age(inSession(oldSent, A), 31 * DAY)
  age(recordOf(young), 29 * DAY)
  age(inSession(youngSent, B), 29 * DAY)
  age(recordOf(looked), 31 * DAY)
  age(recordOf(image), 31 * DAY)
  await store.lookup([looked.id])
  assert.deepEqual((await store.image(image.id))?.bytes, PNG)
  store.close()

  const next = await open(t, root)
  const all = [old, oldSent, young, youngSent, looked, image].map((entry) => entry.id)
  assert.deepEqual(await ids(next, all), [young.id, youngSent.id, looked.id, image.id])
  assert.equal(fs.existsSync(path.join(root, 'sessions', A)), false, 'no empty session folder')
})

test('a message to a session is a use of all its files', async (t) => {
  const root = folder(t)
  const store = await open(t, root)
  const entry = await put(store)
  await (await buildAttachmentContent(store, [entry.id], A)).claim()
  const record = path.join(root, 'sessions', A, entry.id, 'record.json')
  age(record, 31 * DAY)
  await store.touchSession(B)
  assert.ok(unusedFor(record) > 30 * DAY)
  await store.touchSession(A)
  assert.ok(unusedFor(record) < DAY)
  await store.touchSession('../staging')
})

test('a sweep leaves the running upload of another server and clears a dead one', async (t) => {
  const root = folder(t)
  const [one, two] = [await open(t, root), await open(t, root)]
  let finish = () => {}
  const gate = new Promise((resolve) => { finish = () => resolve(undefined) })
  async function* slow() {
    yield Buffer.from('first ')
    await gate
    yield Buffer.from('second')
  }
  const running = one.add(Readable.from(slow()), { mime: 'text/plain', filename: 'slow.txt' })
  const staging = path.join(root, 'staging')
  for (const end = Date.now() + 10_000; !fs.existsSync(staging) || fs.readdirSync(staging).length === 0;) {
    assert.ok(Date.now() < end, 'the upload never wrote its part folder')
    await new Promise((resolve) => setImmediate(resolve))
  }
  const [part] = fs.readdirSync(staging)
  assert.deepEqual(await ids(two, [part.replace('.part', '')]), [], 'not visible before it is whole')

  const dead = path.join(staging, `${randomUUID()}.part`)
  fs.mkdirSync(dead)
  fs.writeFileSync(path.join(dead, 'x.bin'), 'x')
  age(path.join(dead, 'x.bin'), 2 * DAY)
  age(dead, 2 * DAY)

  await two.sweep()
  assert.deepEqual(fs.readdirSync(staging), [part])
  finish()
  const entry = await running
  assert.equal(fs.readFileSync(entry.path, 'utf8'), 'first second')
  assert.deepEqual(await ids(two, [entry.id]), [entry.id])
})

test('a deletion that was cut off is finished, or undone for a used file', async (t) => {
  const root = folder(t)
  const store = await open(t, root)
  const used = await put(store)
  const unused = await put(store)
  age(recordOf(unused), 31 * DAY)
  for (const entry of [used, unused]) {
    fs.renameSync(path.dirname(entry.path), `${path.dirname(entry.path)}.trash`)
  }
  await store.sweep()
  assert.deepEqual(await ids(store, [used.id, unused.id]), [used.id])
  assert.deepEqual(fs.readdirSync(path.join(root, 'staging')), [used.id])
})

test('remove deletes a staged and a sent file; another server sees it at once', async (t) => {
  const root = folder(t)
  const [one, two] = [await open(t, root), await open(t, root)]
  const staged = await put(one)
  const sent = await put(one)
  await (await buildAttachmentContent(one, [sent.id], A)).claim()
  assert.deepEqual(await ids(two, [staged.id, sent.id]), [staged.id, sent.id])
  assert.equal(await one.remove(staged.id), true)
  assert.equal(await one.remove(sent.id), true)
  assert.equal(await one.remove(sent.id), false)
  assert.equal(await one.remove('../staging'), false)
  assert.deepEqual(await ids(two, [staged.id, sent.id]), [])
})

test('only a raster image is given out, and only while its bytes are one', async (t) => {
  const store = await open(t, folder(t))
  const text = await put(store)
  const svg = await put(store, '<svg/>', 'x.svg', 'image/svg+xml')
  const image = await store.add(Readable.from([PNG]), { mime: 'image/png', filename: 'p.png' })
  assert.equal(await store.image(text.id), null)
  assert.equal(await store.image(svg.id), null)
  assert.equal(await store.image(randomUUID()), null)
  assert.deepEqual(await store.image(image.id), { mime: 'image/png', bytes: PNG })
  fs.writeFileSync(image.path, '<html></html')
  assert.equal(await store.image(image.id), null)
})

test('a store creates nothing before the first upload and keeps no process alive', (t) => {
  const root = folder(t)
  const module = pathToFileURL(path.join(import.meta.dirname, 'attachments.mjs')).href
  const code = `import { AttachmentStore } from ${JSON.stringify(module)}; new AttachmentStore()`
  const run = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    env: { ...process.env, SKEIN_ATTACHMENTS_DIR: root },
    timeout: 15000,
    windowsHide: true,
    encoding: 'utf8',
  })
  assert.equal(run.signal, null, 'the process ended by itself')
  assert.equal(run.status, 0, run.stderr)
  assert.equal(fs.existsSync(root), false)
})

test('the folder is the platform data folder, and one variable moves it', (t) => {
  const win = 'C:\\Users\\x\\AppData\\Local'
  const root = defaultAttachmentsRoot
  assert.equal(root('win32', { LOCALAPPDATA: 'D:\\L' }, 'C:\\Users\\x'), 'D:\\L\\Skein\\attachments')
  assert.equal(root('win32', {}, 'C:\\Users\\x'), `${win}\\Skein\\attachments`)
  assert.equal(root('darwin', {}, '/Users/x'), '/Users/x/Library/Application Support/Skein/attachments')
  assert.equal(root('linux', {}, '/home/x'), '/home/x/.local/share/skein/attachments')
  assert.equal(root('linux', { XDG_DATA_HOME: '/d' }, '/home/x'), '/d/skein/attachments')
  assert.equal(root('linux', { XDG_DATA_HOME: 'rel' }, '/home/x'), '/home/x/.local/share/skein/attachments')
  const before = process.env.SKEIN_ATTACHMENTS_DIR
  t.after(() => {
    if (before === undefined) delete process.env.SKEIN_ATTACHMENTS_DIR
    else process.env.SKEIN_ATTACHMENTS_DIR = before
  })
  process.env.SKEIN_ATTACHMENTS_DIR = path.join(os.tmpdir(), 'moved')
  assert.equal(attachmentsRoot(), path.join(os.tmpdir(), 'moved'))
})

test('the read rule names one session folder; an unsure path gets none', () => {
  const rule = (root, platform = 'win32') => readRuleArgs(root, A, platform)
  assert.deepEqual(rule('C:\\Us ers\\x'), ['--allowedTools', `Read(//c/Us ers/x/sessions/${A}/**)`])
  assert.deepEqual(rule('C:\\a (b) [c]{d}!#'), [
    '--allowedTools',
    `Read(//c/a \\(b\\) \\[c\\]\\{d\\}\\!\\#/sessions/${A}/**)`,
  ])
  assert.deepEqual(rule('/home/x/s', 'linux'), ['--allowedTools', `Read(//home/x/s/sessions/${A}/**)`])
  for (const root of ['\\\\server\\share\\x', '\\\\?\\C:\\x', 'C:\\a*b', 'C:\\a?b', 'C:\\a\nb', 'rel']) {
    assert.deepEqual(rule(root), [], root)
  }
  for (const root of ['/a\\b', '/a*', '/a?b', 'rel', '//server/x']) {
    assert.deepEqual(rule(root, 'linux'), [], root)
  }
})
