// The shared contract: tables are consistent and the helpers keep their rules.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  EFFORT_BLANK_LABEL_SESSION,
  EFFORT_BLANK_LABEL_SETTINGS,
  EFFORT_LEVELS,
  effortOptions,
  isEffortLevel,
} from './effort.mjs'
import {
  DEFAULT_PERMISSION_MODE,
  PERMISSION_MODES,
  PERMISSION_MODE_OPTIONS,
} from './permissions.mjs'
import {
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  MAX_INLINE_IMAGE_BYTES,
  MAX_INLINE_PREVIEW_BASE64,
  MAX_LOOKUP_IDS,
  MAX_MESSAGE_TOTAL_BYTES,
  RASTER_IMAGES,
  RASTER_REPLAY_MIME_RE,
  STORED_EXTENSIONS,
  base64Bytes,
  extensionForMime,
  formatAttachmentNote,
  formatLimit,
  isRasterImageMime,
  mimeForName,
  parseAttachmentNote,
} from './attachments.mjs'
import { SESSION_SEGMENTS, modelsApi, sessionsApi } from './routes.mjs'
import { SSE_KINDS } from './sse.mjs'

test('effort levels are the five CLI levels and the blank labels stay separate', () => {
  assert.deepEqual([...EFFORT_LEVELS], ['low', 'medium', 'high', 'xhigh', 'max'])
  assert.equal(isEffortLevel('xhigh'), true)
  assert.equal(isEffortLevel(''), false)
  assert.equal(isEffortLevel('ultra'), false)
  assert.deepEqual(effortOptions(EFFORT_BLANK_LABEL_SESSION)[0], { value: '', label: 'default' })
  assert.deepEqual(effortOptions(EFFORT_BLANK_LABEL_SETTINGS)[0], { value: '', label: 'CLI default' })
  assert.equal(effortOptions('x').length, 6)
})

test('permission modes keep main wording and default to acceptEdits', () => {
  assert.deepEqual([...PERMISSION_MODES], ['acceptEdits', 'default', 'bypassPermissions'])
  assert.equal(DEFAULT_PERMISSION_MODE, 'acceptEdits')
  assert.equal(
    PERMISSION_MODE_OPTIONS.find((mode) => mode.value === 'default')?.label,
    'default — promptable tools denied',
  )
})

test('limits carry the server inline-image rule', () => {
  assert.equal(MAX_INLINE_IMAGE_BYTES, 4 * 1024 * 1024)
  assert.equal(MAX_IMAGE_BYTES, 10 * 1024 * 1024)
  assert.equal(MAX_FILE_BYTES, 25 * 1024 * 1024)
  assert.equal(MAX_MESSAGE_TOTAL_BYTES, 40 * 1024 * 1024)
  assert.equal(MAX_ATTACHMENTS_PER_MESSAGE, 8)
  assert.equal(MAX_LOOKUP_IDS, 1000)
  assert.equal(MAX_INLINE_PREVIEW_BASE64, 6 * 1024 * 1024)
  assert.equal(formatLimit(MAX_INLINE_IMAGE_BYTES), '4 MB')
})

test('image tables agree with each other', () => {
  for (const image of RASTER_IMAGES) {
    assert.equal(isRasterImageMime(image.mime), true)
    assert.equal(STORED_EXTENSIONS.get(image.mime), `.${image.ext}`)
    assert.equal(extensionForMime(image.mime), image.ext)
    assert.equal(mimeForName(`photo.${image.ext}`), image.mime)
  }
  assert.equal(isRasterImageMime('IMAGE/PNG'), true)
  assert.equal(isRasterImageMime('image/svg+xml'), false)
  // The replay pattern is lenient about `image/jpg`; the strict set is not.
  assert.equal(RASTER_REPLAY_MIME_RE.test('image/jpg'), true)
  assert.equal(isRasterImageMime('image/jpg'), false)
  assert.equal(mimeForName('a.JPEG'), 'image/jpeg')
})

test('replay names cover a subset of the stored types', () => {
  assert.equal(extensionForMime('text/csv'), 'csv')
  assert.equal(mimeForName('notes.md?x=1#y'), 'text/markdown')
  // Office documents are stored with an extension but replay as `bin`, as today.
  assert.equal(STORED_EXTENSIONS.get('application/msword'), '.doc')
  assert.equal(extensionForMime('application/msword'), 'bin')
  assert.equal(mimeForName('report.docx'), 'application/octet-stream')
  assert.equal(mimeForName('noextension'), 'application/octet-stream')
})

test('attachment notes and base64 sizes', () => {
  assert.deepEqual(parseAttachmentNote('[Attached file: a b.pdf at C:\\tmp\\x.pdf]'), {
    name: 'a b.pdf',
    path: 'C:\\tmp\\x.pdf',
  })
  assert.deepEqual(parseAttachmentNote(' [Attached file: n.txt at /tmp/n.txt] '), {
    name: 'n.txt',
    path: '/tmp/n.txt',
  })
  assert.equal(parseAttachmentNote('[Attached file: n.txt at relative/n.txt]'), null)
  assert.equal(parseAttachmentNote('hello'), null)
  assert.deepEqual(parseAttachmentNote(formatAttachmentNote('x y.csv', '/tmp/x y.csv')), {
    name: 'x y.csv',
    path: '/tmp/x y.csv',
  })
  assert.equal(base64Bytes('QUJD'), 3)
  assert.equal(base64Bytes('QUI='), 2)
  assert.equal(base64Bytes('QQ=='), 1)
  assert.equal(base64Bytes(''), 0)
})

test('route builders encode ids and match the server segments', () => {
  assert.equal(sessionsApi.list(), '/api/sessions')
  assert.equal(sessionsApi.events(), '/api/sessions/events')
  assert.equal(sessionsApi.attachments(), '/api/sessions/attachments')
  assert.equal(sessionsApi.attachment('a/b'), '/api/sessions/attachments/a%2Fb')
  assert.equal(sessionsApi.attachmentLookup(), '/api/sessions/attachments/lookup')
  assert.equal(sessionsApi.attachmentImage('a/b'), '/api/sessions/attachments/a%2Fb/image')
  assert.equal(sessionsApi.session('s 1'), '/api/sessions/s%201')
  assert.equal(sessionsApi.send('s'), '/api/sessions/s/send')
  assert.equal(sessionsApi.settings('s'), '/api/sessions/s/settings')
  assert.equal(sessionsApi.interrupt('s'), '/api/sessions/s/interrupt')
  assert.equal(sessionsApi.stop('s'), '/api/sessions/s/stop')
  assert.equal(sessionsApi.taskStop('s', 't/1'), '/api/sessions/s/tasks/t%2F1/stop')
  assert.equal(sessionsApi.mcpConsent('C:\\a b'), '/api/sessions/mcp-consent?cwd=C%3A%5Ca%20b')
  assert.equal(modelsApi.catalog(), '/api/models')
  assert.equal(modelsApi.catalog({ refresh: true }), '/api/models?refresh=1')
  assert.equal(SESSION_SEGMENTS.mcpConsent, 'mcp-consent')
})

test('SSE kinds are the four the server writes', () => {
  assert.deepEqual(Object.values(SSE_KINDS).sort(), ['event', 'hello', 'index', 'state'])
})
