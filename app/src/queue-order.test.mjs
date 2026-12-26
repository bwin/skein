import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'
import { row } from './sessions/store-harness.mjs'

const {
  countPausedQueueItems,
  countQueue,
  hasFailedQueueItem,
  insertRunnableItem,
  isFailedQueueItem,
  orderQueueItems,
  pauseQueueItem,
  queueGroupRank,
  reorderQueueItem,
  resumeQueueItem,
  retryQueueItem,
  runnableQueueHead,
  steerQueueItem,
  updateQueueItemText,
} = await loadTs(new URL('./queue-order.ts', import.meta.url))

function ids(items) {
  return items.map((entry) => entry.id)
}

test('orderQueueItems is queued → failed → paused, stable in each group', () => {
  const items = [
    row('a'),
    row('p1', { paused: true }),
    row('f1', { state: 'failed' }),
    row('b'),
    row('f2', { state: 'failed' }),
    row('p2', { paused: true }),
  ]
  assert.deepEqual(ids(orderQueueItems(items)), ['a', 'b', 'f1', 'f2', 'p1', 'p2'])
  assert.equal(queueGroupRank(row('a')), 0)
  assert.equal(queueGroupRank(row('f', { state: 'failed' })), 1)
  assert.equal(queueGroupRank(row('p', { paused: true })), 2)
  assert.equal(isFailedQueueItem(row('f', { state: 'failed' })), true)
})

test('insertRunnableItem lands above failed and paused, not at array end', () => {
  const items = [
    row('a'),
    row('f', { state: 'failed' }),
    row('p', { paused: true }),
  ]
  assert.deepEqual(ids(insertRunnableItem(items, row('b'))), ['a', 'b', 'f', 'p'])
})

test('pause moves to the paused bottom and refuses sending/failed rows', () => {
  const items = [
    row('a'),
    row('f', { state: 'failed' }),
    row('p1', { paused: true }),
    row('b'),
    row('p2', { paused: true }),
  ]
  assert.deepEqual(ids(pauseQueueItem(items, 'b')), [
    'a',
    'f',
    'p1',
    'p2',
    'b',
  ])
  assert.equal(pauseQueueItem(items, 'p1'), items)
  const sending = [row('s', { state: 'sending' })]
  const failed = [row('f', { state: 'failed' })]
  assert.equal(pauseQueueItem(sending, 's'), sending)
  assert.equal(pauseQueueItem(failed, 'f'), failed)
})

test('resume clears paused and lands at the queued bottom before failed', () => {
  const items = [
    row('a'),
    row('f', { state: 'failed' }),
    row('p1', { paused: true }),
    row('p2', { paused: true }),
  ]
  const next = resumeQueueItem(items, 'p1')
  assert.deepEqual(ids(next), ['a', 'p1', 'f', 'p2'])
  assert.equal(next[1].paused, undefined)
  assert.equal(resumeQueueItem(next, 'p1'), next)
})

test('retry clears the error and goes to the front, behind a row being sent', () => {
  const failed = row('f', { state: 'failed', error: 'no' })
  const items = [row('a'), failed, row('g', { state: 'failed' }), row('p', { paused: true })]
  const next = retryQueueItem(items, 'f')
  assert.deepEqual(ids(next), ['f', 'a', 'g', 'p'])
  assert.deepEqual(next[0], row('f'))
  const sending = [row('s', { state: 'sending' }), row('a'), failed]
  assert.deepEqual(ids(retryQueueItem(sending, 'f')), ['s', 'f', 'a'])
  assert.deepEqual(ids(retryQueueItem([row('s', { state: 'sending' }), failed], 'f')), ['s', 'f'])
  assert.deepEqual(retryQueueItem([failed], 'f'), [row('f')])
  assert.equal(retryQueueItem(items, 'a'), items)
  assert.equal(retryQueueItem(items, 'p'), items)
})

test('a failed row holds the queue; a paused one does not', () => {
  assert.equal(hasFailedQueueItem([row('a'), row('f', { state: 'failed' })]), true)
  assert.equal(hasFailedQueueItem([row('a'), row('p', { paused: true })]), false)
})

test('runnableQueueHead skips paused rows and stops at a failed one', () => {
  assert.equal(runnableQueueHead([row('p', { paused: true }), row('a')])?.id, 'a')
  assert.equal(runnableQueueHead([row('f', { state: 'failed' }), row('a')])?.id, 'f')
  assert.equal(runnableQueueHead([row('p', { paused: true })]), null)
})

test('reorder stays inside the queued/paused group and rejects failed targets', () => {
  const items = [
    row('a'),
    row('b'),
    row('f', { state: 'failed' }),
    row('p1', { paused: true }),
    row('p2', { paused: true }),
  ]

  assert.deepEqual(ids(reorderQueueItem(items, 'a', 'b')), [
    'a',
    'b',
    'f',
    'p1',
    'p2',
  ])
  assert.deepEqual(ids(reorderQueueItem(items, 'b', 'a')), [
    'b',
    'a',
    'f',
    'p1',
    'p2',
  ])
  assert.equal(reorderQueueItem(items, 'a', 'f'), items)
  assert.equal(reorderQueueItem(items, 'f', 'a'), items)

  assert.deepEqual(ids(reorderQueueItem(items, 'a', null)), [
    'b',
    'a',
    'f',
    'p1',
    'p2',
  ])
  assert.deepEqual(ids(reorderQueueItem(items, 'p1', null)), [
    'a',
    'b',
    'f',
    'p2',
    'p1',
  ])
})

test('steer only moves a runnable queued row, never failed or paused', () => {
  const items = [
    row('a'),
    row('b'),
    row('f', { state: 'failed' }),
    row('p1', { paused: true }),
  ]
  assert.deepEqual(ids(steerQueueItem(items, 'b')), [
    'b',
    'a',
    'f',
    'p1',
  ])
  assert.equal(steerQueueItem(items, 'p1'), items)
  assert.equal(steerQueueItem(items, 'f'), items)
})

test('updateQueueItemText keeps paused and position but rejects empty text', () => {
  const items = [row('a'), row('p1', { paused: true }), row('p2', { paused: true })]
  const next = updateQueueItemText(items, 'p1', 'edited prompt')
  assert.deepEqual(ids(next), ['a', 'p1', 'p2'])
  assert.equal(next[1].text, 'edited prompt')
  assert.equal(next[1].paused, true)
  assert.equal(updateQueueItemText(next, 'p1', '   '), next)
})

test('countPausedQueueItems counts the trailing group', () => {
  assert.equal(
    countPausedQueueItems([
      row('a'),
      row('f', { state: 'failed' }),
      row('p1', { paused: true }),
      row('p2', { paused: true }),
    ]),
    2,
  )
})

test('countQueue tells waiting rows from failed, sending and paused ones', () => {
  const items = [
    row('s', { state: 'sending' }),
    row('a'),
    row('f', { state: 'failed' }),
    row('p', { paused: true }),
  ]
  assert.deepEqual(countQueue(items), { total: 4, runnable: 1, paused: 1 })
})
