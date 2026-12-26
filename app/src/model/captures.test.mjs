// `buildModel` and the turn footers over every capture in `fixtures/`: the
// recorded structure with made-up content (fixtures/README.md). The readable
// columns say what changed when a hash no longer matches.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { loadTs } from '../../tests/helpers/load-ts.mjs'

const { buildModel, buildTurnFooters, taskStatus, EMPTY_MODEL } = await loadTs(
  new URL('../model.ts', import.meta.url),
)
const CAPTURES = new URL('../../../fixtures/', import.meta.url)

// events, root entries, entries per branch, task states, footers, sha256 of
// the model and of the footers.
const EXPECTED = {
  'background-agent': [75, 3, [2], 'completed', 1, '3cb555cd7934374e', '35a71e7432d20170'],
  'baseline-2turns': [52, 3, [], '', 1, '521a7de4a6f798cf', '2aa8fcb617fc17db'],
  'concurrent-2': [164, 3, [3, 2], 'completed completed', 1, '62615e73590b2757', '2b709f79eb3cda8d'],
  'deep-3': [159, 2, [1, 5], 'completed completed', 1, '7d445e779587537c', '3a0efe2f0acc09e6'],
  'long-concurrency': [408, 3, [28, 23], 'completed completed', 1, '8da7b6e404c40289', '980c5e5880601887'],
  'mode-manual-nosettings': [11, 1, [], '', 1, '773c5753e07e5e8e', '3cac40651c35cc1c'],
  'permission-bash': [36, 2, [], '', 1, 'd2015fe4714c9f0f', '8a4724a9f60e5c6b'],
  'permission-deny': [52, 2, [], '', 1, '87e7f031ff35d68b', 'b2940b3c5af34f61'],
  'permission-denyfirst': [144, 4, [2, 5], 'completed completed', 1, '730409fe259cd911', '272df06930c4e0d0'],
  'permission-mcp': [44, 3, [], '', 1, 'b22eaa78f087add5', 'bf509c435a5fe897'],
  'permission-queue': [120, 4, [1, 1], 'completed completed', 1, '70f507e91c3c26be', '391d14fe6987ba7e'],
  'permission-subagent': [72, 3, [1], 'completed', 1, 'd5277395e6a14741', '8735701dc65f865d'],
  'permission-timeout': [24, 2, [], '', 1, '35f261ed391a796b', '2984d155ed83cf7b'],
  'resume-after-subagent': [28, 1, [], '', 1, '120909ab31389175', '9ef96269d314f6b7'],
  'subagent-forwarded': [69, 2, [1], 'completed', 1, 'cf387d62c991d925', '5922560c03daad60'],
  'subagent-noverbose': [0, 0, [], '', 0, 'f1f063e671401c81', '4f53cda18c2baa0c'],
  'subagent-plain': [63, 2, [1], 'completed', 1, '806bbb0ec8062343', 'd7bd7539117622a6'],
}

const lines = (name) =>
  readFileSync(new URL(name, CAPTURES), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)

test('every capture has an expectation', () => {
  const names = readdirSync(CAPTURES)
    .filter((name) => /^[^.]+\.jsonl$/.test(name))
    .map((name) => name.slice(0, -'.jsonl'.length))
  assert.deepEqual(names.sort(), Object.keys(EXPECTED).sort())
})

for (const [name, expected] of Object.entries(EXPECTED)) {
  test(`capture ${name}`, () => {
    const events = lines(`${name}.jsonl`)
    const input = JSON.stringify(events)
    const arrivals = lines(`${name}.arrivals.jsonl`)
    const model = buildModel(events)
    const footers = buildTurnFooters(
      model,
      events.map((event, index) => ({ t: arrivals[index].t, event })),
      { effort: 'high', startedAt: 1_000 },
    )
    assert.deepEqual(
      [
        model.eventCount,
        model.entries.length,
        Object.values(model.branches).map((branch) => branch.entries.length),
        Object.values(model.tasks).map(taskStatus).join(' '),
        footers.length,
        hash(model),
        hash(footers),
      ],
      expected,
    )
    assert.equal(JSON.stringify(events), input, 'the events are not changed')
  })
}

// What a reader can check in the .jsonl file itself.
test('permission-deny: the Write call that the result lists as denied carries that denial', () => {
  const model = buildModel(lines('permission-deny.jsonl'))
  const write = model.entries.find((entry) => entry.kind === 'tool' && entry.name === 'Write')
  assert.equal(write.toolUseId, 'toolu_010901OrchardMadeUp00000')
  assert.deepEqual(model.denials, {
    toolu_010901OrchardMadeUp00000: { toolName: 'Write', message: 'Denied by policy' },
  })
})

test('deep-3: the inner agent hangs under the outer one at depth 2; both completed', () => {
  const { tasks } = buildModel(lines('deep-3.jsonl'))
  const view = (id) => [tasks[id].parentTaskId, tasks[id].spawnDepth, tasks[id].description, taskStatus(tasks[id])]
  assert.deepEqual(view('a0500100000000000'), [null, 1, 'Pass the line count on', 'completed'])
  assert.deepEqual(view('a0500200000000000'), ['a0500100000000000', 2, 'Count the lines', 'completed'])
})

test('background-agent: the agent is backgrounded and launched, and completed by its notification', () => {
  const task = buildModel(lines('background-agent.jsonl')).tasks.a1700100000000000
  assert.deepEqual(
    [task.isBackgrounded, task.asyncLaunched, task.description, taskStatus(task)],
    [true, true, 'Wait, then count the lines', 'completed'],
  )
})

test('no events give the empty model, as a fresh object each time', () => {
  const model = buildModel([])
  assert.deepEqual(model, EMPTY_MODEL)
  assert.notEqual(model.context, buildModel([]).context)
})
