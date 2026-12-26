// The title of a session whose first prompt has files and no text (W5.2): a
// file name, the same in the live list, on disk, and after a restart. Every
// test has its own temporary folders; the process and the CLI are replaced.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { formatAttachmentNote } from '../shared/attachments.mjs'
import { attachmentTitle } from '../shared/session-title.mjs'
import { AttachmentStore } from './attachments.mjs'
import { sessionDir } from './attachment-files.mjs'
import { TITLE_FILE, readTitle } from './attachment-title.mjs'
import { LiveError } from './live-error.mjs'
import { SessionIndex } from './session-index.mjs'
import { SessionRegistry } from './session-registry.mjs'
import { sendMessage } from './attachments-http.mjs'
import { PNG, replaceProcess } from './test-http.mjs'

const DAY = 24 * 60 * 60 * 1000

/** A prompt line as the CLI writes it: the blocks it was sent. */
const promptLine = (content) =>
  JSON.stringify({
    type: 'user',
    uuid: 'u1',
    timestamp: '2026-12-19T09:00:00.000Z',
    cwd: os.tmpdir(),
    message: { role: 'user', content },
  })

/**
 * One server: a registry on a temporary projects folder, an attachment store,
 * and a process that records what it is sent (`sent`) and can refuse (`fail`).
 * `restart()` is another registry and store on the same folders.
 */
function setup(t) {
  const dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'skein-title-')))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const root = path.join(dir, 'attachments')
  const projects = path.join(dir, 'projects')
  fs.mkdirSync(path.join(projects, 'p'), { recursive: true })
  const sent = []
  const control = { fail: null }
  replaceProcess(t, function send(text, blocks) {
    if (control.fail) throw control.fail
    sent.push({ text, blocks })
    // As the real one: the echo carries the typed text only.
    const content = text.trim() ? [{ type: 'text', text }] : []
    this.pushEvent({
      type: 'user',
      message: { role: 'user', content },
      skein_local: true,
    })
  })

  const open = () => {
    const store = new AttachmentStore({ root })
    const registry = new SessionRegistry({
      claudeBin: path.join(dir, 'none.exe'),
      projectsDir: projects,
      defaultCwd: dir,
    })
    registry.useAttachments(store)
    t.after(() => {
      store.close()
      registry.dispose()
    })
    const upload = (name, bytes = Buffer.from('hello'), mime = 'text/plain') =>
      store.add(Readable.from([bytes]), { mime, filename: name })
    const create = async () => (await registry.create({ cwd: dir })).session.id
    const send = (id, text, ...files) =>
      sendMessage(store, registry, id, { text, attachments: files.map((file) => file.id) }, {})
    const titles = async () =>
      Object.fromEntries((await registry.list()).sessions.map((s) => [s.id, s.title]))
    return { store, registry, upload, create, send, titles }
  }

  /** What the CLI writes for the last send: the file the index reads. */
  const persist = (id, last = sent.at(-1)) => {
    const content = [...(last.text.trim() ? [{ type: 'text', text: last.text }] : []), ...last.blocks]
    fs.writeFileSync(path.join(projects, 'p', `${id}.jsonl`), `${promptLine(content)}\n`)
  }
  const diskIndex = () => new SessionIndex({ projectsDir: projects, defaultCwd: dir })
  return { dir, root, projects, sent, control, open, persist, diskIndex, folderOf: (id) => sessionDir(root, id) }
}

test('one file is its name; more are the first name and how many more', () => {
  assert.equal(attachmentTitle(['name.txt']), 'name.txt')
  assert.equal(attachmentTitle(['name.png', 'b.txt']), 'name.png + 1 more')
  assert.equal(attachmentTitle(['name.png', 'b.txt', 'c.txt']), 'name.png + 2 more')
  assert.equal(attachmentTitle([]), '')
  assert.equal(attachmentTitle(['', '  ']), '')
})

test('names from users: the same twice, newlines, brackets, very long', () => {
  assert.equal(attachmentTitle(['a.png', 'a.png']), 'a.png + 1 more')
  assert.equal(attachmentTitle(['a\n  b[1].txt']), 'a b[1].txt')
  const long = attachmentTitle(['x'.repeat(500), 'y.txt'])
  assert.ok(long.endsWith('… + 1 more'), long)
  assert.ok(long.length < 140, String(long.length))
  assert.ok(attachmentTitle(['x'.repeat(500)]).length <= 120)
})

test('live: a first prompt of files names the session, and the message is unchanged', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  assert.equal((await app.titles())[id], 'New session')
  const text = await app.upload('name.txt')
  const image = await app.upload('shot.png', PNG, 'image/png')

  const answer = await app.send(id, '', text, image)
  assert.equal(answer.title, 'name.txt + 1 more')
  assert.ok(answer.state)
  assert.equal((await app.titles())[id], 'name.txt + 1 more')
  // Claude gets the note and the inline image, and no invented text.
  assert.equal(server.sent[0].text, '')
  assert.deepEqual(server.sent[0].blocks.map((block) => block.type), ['text', 'image'])
  assert.match(server.sent[0].blocks[0].text, /^\[Attached file: name\.txt at /)
  assert.equal(await readTitle(app.store.root, id), 'name.txt + 1 more')
})

test('on disk, after the process ended and after a restart: the same title', async (t) => {
  const server = setup(t)
  const first = server.open()
  const id = await first.create()
  const image = await first.upload('shot.png', PNG, 'image/png')
  await first.send(id, '', image)
  const live = (await first.titles())[id]
  assert.equal(live, 'shot.png')

  server.persist(id)
  // The registry still has the session; the list now comes from the file.
  assert.equal((await first.titles())[id], live)
  const restarted = server.open()
  assert.equal((await restarted.titles())[id], live)
  const meta = await restarted.registry.index.get(id)
  assert.equal(meta?.title, live)
})

test('text with files keeps its text, and no title file is written', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  const file = await app.upload('name.txt')
  const answer = await app.send(id, 'Please read this', file)
  assert.equal(answer.title, undefined)
  assert.equal(await readTitle(app.store.root, id), '')
  assert.equal((await app.titles())[id], 'Please read this')
  server.persist(id)
  assert.equal((await server.open().titles())[id], 'Please read this')
})

test('a title the user set wins over the file name', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  await app.send(id, '', await app.upload('name.txt'))
  server.persist(id)
  fs.appendFileSync(
    path.join(server.projects, 'p', `${id}.jsonl`),
    `${JSON.stringify({ type: 'custom-title', customTitle: 'My own', sessionId: id })}\n`,
  )
  assert.equal((await server.open().titles())[id], 'My own')
})

test('a failed first send leaves no title and no folder; a retry names it', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  const file = await app.upload('name.txt')
  server.control.fail = new LiveError('No live session is running.', 409)
  await assert.rejects(app.send(id, '', file), (/** @type {any} */ error) => error.statusCode === 409)
  assert.equal(fs.existsSync(server.folderOf(id)), false)
  assert.equal(await readTitle(app.store.root, id), '')
  assert.equal((await app.titles())[id], 'New session')
  // The file went back to where it was, so the same send can be repeated.
  server.control.fail = null
  const answer = await app.send(id, '', file)
  assert.equal(answer.title, 'name.txt')
  assert.equal((await app.titles())[id], 'name.txt')
})

test('the title is written once and never overwritten', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  assert.equal(await app.store.writeTitle(id, 'first.txt'), true)
  assert.equal(await app.store.writeTitle(id, 'second.txt'), false)
  assert.equal(await app.store.readTitle(id), 'first.txt')
  // Not a stored file: nothing that walks the folders takes it for one.
  assert.equal(fs.existsSync(path.join(server.folderOf(id), 'title.json')), true)
  assert.deepEqual(await app.store.lookup([id, TITLE_FILE]), [])
  await app.store.touchSession(id)
  assert.equal(await app.store.readTitle(id), 'first.txt')
})

test('a later prompt of files, or a session already on disk, writes no title', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  await app.send(id, 'hello', await app.upload('one.txt'))
  const second = await app.upload('two.txt')
  const answer = await app.send(id, '', second)
  assert.equal(answer.title, undefined)
  assert.equal(await readTitle(app.store.root, id), '')

  // A session that has its own transcript: its first prompt is not now.
  const old = '11111111-2222-4333-8444-555555555555'
  fs.writeFileSync(
    path.join(server.projects, 'p', `${old}.jsonl`),
    `${promptLine('an older question')}\n`,
  )
  await app.registry.attach(old, {})
  const sentBefore = server.sent.length
  const third = await app.send(old, '', await app.upload('three.txt'))
  assert.equal(third.title, undefined)
  assert.equal(server.sent.length, sentBefore + 1)
  assert.equal((await app.titles())[old], 'an older question')
})

test('files that expired after 30 days: the title stays, the files go', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  const file = await app.upload('name.txt')
  // The send touches its files once it has returned, without waiting for it:
  // that touch has to finish before the record is aged.
  const touches = []
  const touch = app.store.touchSession.bind(app.store)
  app.store.touchSession = (sessionId) => {
    const done = touch(sessionId)
    touches.push(done)
    return done
  }
  await app.send(id, '', file)
  server.persist(id)
  assert.equal(touches.length, 1)
  await Promise.all(touches)
  const sentRecord = path.join(server.folderOf(id), file.id, 'record.json')
  assert.ok(fs.existsSync(sentRecord))
  const old = new Date(Date.now() - 31 * DAY)
  fs.utimesSync(sentRecord, old, old)
  await app.store.sweep()
  assert.equal(fs.existsSync(path.join(server.folderOf(id), file.id)), false)
  assert.equal(fs.existsSync(path.join(server.folderOf(id), TITLE_FILE)), true)
  assert.equal((await server.open().titles())[id], 'name.txt')
})

test('without the attachment folder the notes in the prompt name a file', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  await app.send(id, '', await app.upload('name.txt'), await app.upload('b.txt'))
  server.persist(id)
  fs.rmSync(server.folderOf(id), { recursive: true, force: true })
  assert.equal((await server.open().titles())[id], 'name.txt + 1 more')
})

test('an old session with a file note and no title file is named by the file, not the note', async (t) => {
  const server = setup(t)
  const id = '22222222-2222-4333-8444-555555555555'
  const note = (name) => ({ type: 'text', text: formatAttachmentNote(name, `/data/${name}`) })
  fs.writeFileSync(path.join(server.projects, 'p', `${id}.jsonl`), `${promptLine([note('plan.md')])}\n`)
  const other = '33333333-2222-4333-8444-555555555555'
  fs.writeFileSync(
    path.join(server.projects, 'p', `${other}.jsonl`),
    `${promptLine([note('a.md'), note('b.md'), note('c.md')])}\n`,
  )
  const titles = await server.open().titles()
  assert.equal(titles[id], 'plan.md')
  assert.equal(titles[other], 'a.md + 2 more')
})

test('an image with no known name: the next prompt with text, else a made-up name', async (t) => {
  const server = setup(t)
  const image = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }
  const file = (id, ...lines) =>
    fs.writeFileSync(path.join(server.projects, 'p', `${id}.jsonl`), `${lines.join('\n')}\n`)
  const withNext = '44444444-2222-4333-8444-555555555555'
  const alone = '55555555-2222-4333-8444-555555555555'
  file(withNext, promptLine([image]), promptLine('what is in it?'))
  file(alone, promptLine([image, image]))
  const titles = await server.open().titles()
  assert.equal(titles[withNext], 'what is in it?')
  assert.equal(titles[alone], 'image-1.png + 1 more')
})

test('a first prompt too long for the head window is named by its title file', async (t) => {
  const server = setup(t)
  const app = server.open()
  const id = await app.create()
  const image = await app.upload('big.png', PNG, 'image/png')
  await app.send(id, '', image)
  // About 4 MB of images is a line of 5.5 MB, longer than the index reads.
  const huge = { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'A'.repeat(5.5 * 1024 * 1024) } }
  fs.writeFileSync(path.join(server.projects, 'p', `${id}.jsonl`), `${promptLine([huge])}\n`)
  assert.equal((await server.open().titles())[id], 'big.png')

  // The same line with no title file cannot be read: this is the one case left.
  fs.rmSync(server.folderOf(id), { recursive: true, force: true })
  assert.equal((await server.open().titles())[id], 'Untitled session')
})

test('only a session with no text of its own asks for the title file', async (t) => {
  const server = setup(t)
  const asked = []
  const index = server.diskIndex()
  index.fileTitle = async (id) => {
    asked.push(id)
    return ''
  }
  const withText = '66666666-2222-4333-8444-555555555555'
  const filesOnly = '77777777-2222-4333-8444-555555555555'
  const note = { type: 'text', text: formatAttachmentNote('a.txt', '/data/a.txt') }
  fs.writeFileSync(path.join(server.projects, 'p', `${withText}.jsonl`), `${promptLine('hello')}\n`)
  fs.writeFileSync(path.join(server.projects, 'p', `${filesOnly}.jsonl`), `${promptLine([note])}\n`)
  await index.scan()
  assert.deepEqual(asked, [filesOnly])
  await index.scan()
  assert.deepEqual(asked, [filesOnly], 'a file that did not change is not read again')
})
