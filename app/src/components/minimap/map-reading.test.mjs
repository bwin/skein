// What the minimap reads without a DOM: whether a new measurement redraws, the
// hover card of a half-turn or a hand-back, and the transcript's data-mm hooks.
// A row is given as `{ dataset }`, the only part of the element these read.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../../tests/helpers/load-ts.mjs'

const [{ sameMetrics }, { readPreview }, classify] = await loadTs([
  new URL('./same-metrics.ts', import.meta.url),
  new URL('./preview.ts', import.meta.url),
  new URL('./classify.ts', import.meta.url),
])
const { readStatus, readEntryInfo, bandStatusWord } = classify

const element = {}
const mark = (tone, key, extra) => ({
  key, tone, status: null, label: key, count: 1, top: 0, height: 10, container: null,
  report: null, ...extra,
})
const half = (role, bands = [], turn = 1) => ({
  key: `${role}-${turn}`, role, turn, element, texts: [], lines: [], top: 0, bottom: 100, bands,
})
const map = (messages, turnTotal = 1) => ({
  content: 1000, viewport: 500, track: 400, surfaceWidth: 60, messages, turnTotal, folds: [],
})

function measured() {
  return {
    ...map([
      {
        ...half('assistant', [mark('shell', 'b1', { report: { lines: 3, excerpt: 'done' } })]),
        lines: [{ top: 4, leftFraction: 0.1, widthFraction: 0.5 }],
      },
    ]),
    folds: [{ key: 'f', top: 50, preTokens: 10, postTokens: 2, trigger: 'auto', durationMs: 9 }],
  }
}

test('a measurement within half a pixel draws the same map', () => {
  const next = measured()
  next.content += 0.4
  next.messages[0].bands[0].top += 0.4
  next.folds[0].top -= 0.4
  next.messages[0].lines[0].leftFraction += 0.001
  assert.equal(sameMetrics(measured(), next), true)
})

test('a change of size, count, line, band, report, element or fold draws a new map', () => {
  const changes = {
    content: (m) => { m.content += 0.5 },
    turns: (m) => { m.turnTotal = 2 },
    'line span': (m) => { m.messages[0].lines[0].widthFraction += 0.003 },
    'band label': (m) => { m.messages[0].bands[0].label = 'Read' },
    'report excerpt': (m) => { m.messages[0].bands[0].report.excerpt = 'other' },
    element: (m) => { m.messages[0].element = {} },
    'fold trigger': (m) => { m.folds[0].trigger = 'manual' },
    'one more message': (m) => { m.messages.push(half('user', [], 2)) },
  }
  for (const [name, change] of Object.entries(changes)) {
    const next = measured()
    change(next)
    assert.equal(sameMetrics(measured(), next), false, name)
  }
})

test('a half-turn card counts tools, thoughts and attached files, and names the tools once', () => {
  const bands = [
    mark('shell', 'Bash'),
    mark('file', 'Read'),
    mark('shell', 'Bash', { key: 'b2' }),
    mark('thinking', 'thinking'),
    mark('hand-back', 'hand-back', { report: { lines: 4, excerpt: 'r' } }),
    mark('image', 'shot.png', { count: 3 }),
  ]
  assert.deepEqual(readPreview(0, map([half('assistant', bands)], 2)), {
    index: 0,
    report: null,
    role: 'assistant',
    turn: 1,
    total: 2,
    opening: '',
    closing: '',
    showEllipsis: false,
    hasText: false,
    summary: 'Bash · Read · thinking · shot.png',
    tools: 3,
    thoughts: 1,
    attachments: 3,
  })
})

test('a card names at most six tools', () => {
  const bands = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((key) => mark('other', key))
  assert.equal(readPreview(0, map([half('assistant', bands)])).summary, 'a · b · c · d · e · f')
})

test('a prompt without text says whether it only carried attachments', () => {
  const files = readPreview(0, map([half('user', [mark('document', 'a.pdf', { count: 2 })])]))
  assert.deepEqual([files.opening, files.hasText, files.attachments], ['attachments only', false, 2])
  const nothing = readPreview(0, map([half('user')]))
  assert.deepEqual([nothing.opening, nothing.summary], ['no prompt text', 'no tool activity'])
})

test('no card for a half-turn that does not exist', () => {
  assert.equal(readPreview(1, map([half('user')])), null)
})

test('a hand-back band shows its report instead of its half-turn', () => {
  const bands = [
    mark('shell', 'Bash'),
    mark('hand-back', 'r1', { label: 'background report', report: { lines: null, excerpt: '' } }),
  ]
  const card = readPreview(0, map([half('assistant', bands)]), 'r1')
  assert.deepEqual(card, {
    index: 0,
    report: { bandKey: 'r1', label: 'background report', lines: null },
    role: 'assistant',
    turn: 1,
    total: 1,
    opening: '—',
    closing: '',
    showEllipsis: false,
    hasText: true,
    summary: 'background report',
    tools: 1,
    thoughts: 0,
    attachments: 0,
  })
  assert.equal(readPreview(0, map([half('assistant', bands)]), 'Bash').report, null)
})

test('a long report is cut at a word near 200 characters', () => {
  const card = (excerpt) =>
    readPreview(0, map([half('assistant', [mark('hand-back', 'r', { report: { lines: 1, excerpt } })])]), 'r')
      .opening
  const words = 'abcd '.repeat(50)
  assert.equal(card(words), `${'abcd '.repeat(39)}abcd…`)
  assert.equal(card('x'.repeat(250)), `${'x'.repeat(200)}…`)
  assert.equal(card(`a ${'x'.repeat(248)}`), `a ${'x'.repeat(198)}…`)
  assert.equal(card('y'.repeat(200)), 'y'.repeat(200))
})

test('a row status is running, failed, queued or async, and anything else is completed', () => {
  const status = (mmStatus) => readStatus({ dataset: { mmStatus } })
  assert.deepEqual(
    ['running', 'failed', 'queued', 'async', 'done', undefined].map(status),
    ['running', 'failed', 'queued', 'async', 'completed', 'completed'],
  )
  assert.deepEqual(
    ['async', 'completed', 'failed'].map(bandStatusWord),
    ['launched', 'done', 'failed'],
  )
})

test('text and turn heads are messages; thinking, tools, tasks and rollups are bands', () => {
  const info = (dataset) => readEntryInfo({ dataset })
  assert.deepEqual(info({ mmKind: 'text', mmRole: 'user' }), { role: 'user' })
  assert.deepEqual(info({ mmKind: 'turn-head', mmRole: 'assistant' }), { role: 'assistant' })
  assert.deepEqual(info({ mmKind: 'thinking' }), {
    role: null, tone: 'thinking', status: null, label: 'thinking',
  })
  assert.deepEqual(info({ mmKind: 'tool', mmTool: 'Grep', mmStatus: 'failed' }), {
    role: null, tone: 'search', status: 'failed', label: 'Grep',
  })
  assert.deepEqual(info({ mmKind: 'task', mmStatus: 'async' }), {
    role: null, tone: 'agent', status: 'async', label: 'task',
  })
  assert.deepEqual(info({ mmKind: 'rollup' }), {
    role: null, tone: 'agent', status: 'completed', label: 'rollup',
  })
})

test('a row without a role or tool name, a hand-back and a footer are neither', () => {
  const info = (dataset) => readEntryInfo({ dataset })
  assert.equal(info({ mmKind: 'text', mmRole: 'system' }), null)
  assert.equal(info({ mmKind: 'tool' }), null)
  assert.equal(info({ mmKind: 'handback' }), null)
  assert.equal(info({ mmKind: 'footer' }), null)
  assert.equal(info({}), null)
})
