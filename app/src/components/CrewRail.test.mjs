// The crew rail's tree order, which the crew picker numbers. Expected orders
// are written out by hand.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { crewOrder } = await loadTs(new URL('./CrewRail.tsx', import.meta.url))

/** A subagent; `spawnOrder` and `spawnDepth` place it. */
function sub(taskId, spawnOrder, spawnDepth, parentTaskId = null, patch = {}) {
  return {
    taskId, toolUseId: `tu-${taskId}`, description: taskId, taskType: 'local_agent',
    spawnOrder, spawnDepth, parentTaskId, isBackgrounded: false, updatedStatus: null,
    notificationStatus: null, ...patch,
  }
}
const order = (list) =>
  crewOrder({ tasks: Object.fromEntries(list.map((task) => [task.taskId, task])) }).map(
    (item) => `${item.task.taskId}@${item.depth}`,
  )

test('roots come by depth, then spawn order, then name; children follow their parent', () => {
  const tasks = [
    sub('deep', 0, 2),
    sub('r2', 2, 1),
    sub('c2', 5, 0, 'r1'),
    sub('g', 6, 3, 'c1'),
    sub('beta', 7, 1),
    sub('r1', 1, 1),
    sub('c1', 3, 2, 'r1'),
    sub('alpha', 7, 1),
  ]
  assert.deepEqual(order(tasks), [
    'r1@1', 'c1@2', 'g@3', 'c2@2', 'r2@1', 'alpha@1', 'beta@1', 'deep@2',
  ])
})

test('only local agents are listed, and an agent whose parent is gone is a root', () => {
  const tasks = [
    sub('r1', 1, 1),
    sub('orphan', 4, 2, 'gone'),
    sub('shell', 2, 1, null, { taskType: 'local_bash' }),
    sub('kid', 3, 2, 'shell'),
  ]
  assert.deepEqual(order(tasks), ['r1@1', 'kid@2', 'orphan@2'])
})

test('agents in a parent cycle are still listed once each', () => {
  const tasks = [sub('y', 2, 0, 'x'), sub('x', 1, 0, 'y'), sub('z', 3, 1)]
  assert.deepEqual(order(tasks), ['z@1', 'x@1', 'y@2'])
})

test('each item carries its task status', () => {
  const tasks = [
    sub('a', 1, 1, null, { updatedStatus: 'failed' }),
    sub('b', 2, 1, null, { isBackgrounded: true }),
    sub('c', 3, 1),
  ]
  const items = crewOrder({ tasks: Object.fromEntries(tasks.map((task) => [task.taskId, task])) })
  assert.deepEqual(
    items.map((item) => [item.task.toolUseId, item.status]),
    [['tu-a', 'failed'], ['tu-b', 'async-launched'], ['tu-c', 'running']],
  )
})
