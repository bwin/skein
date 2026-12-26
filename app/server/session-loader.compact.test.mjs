// Durable compaction boundary replay: a reloaded session must include the CLI's
// `system/compact_boundary` row in transcript order with its metadata intact,
// while every other system row stays internal. No server, no CLI calls.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadSession } from './session-loader.mjs'
import { mergeHistory } from './session-registry.mjs'

const BASE_TIME = Date.parse('2026-11-20T10:00:00.000Z')
const SESSION_ID = '11111111-2222-3333-4444-555555555555'

// The shape the CLI writes, with invented values. Undocumented fields are
// optional to the loader, but this fixture pins the whole object so a rename or
// a normalization would fail the test.
const COMPACT_METADATA = {
  trigger: 'auto',
  preTokens: 340000,
  postTokens: 20000,
  cumulativeDroppedTokens: 320000,
  durationMs: 50,
  precomputed: true,
  preCompactDiscoveredTools: ['WebFetch', 'WebSearch'],
}

function iso(seconds) {
  return new Date(BASE_TIME + seconds * 1000).toISOString()
}

function tempSession(lines, name = 'session') {
  const root = mkdtempSync(path.join(os.tmpdir(), 'skein-compact-boundary-'))
  const filePath = path.join(root, `${name}.jsonl`)
  writeFileSync(
    filePath,
    `${lines.map((line) => JSON.stringify(line)).join('\n')}\n`,
    'utf8',
  )
  return { root, filePath }
}

function sessionEntry(filePath) {
  return {
    id: SESSION_ID,
    filePath,
    updatedAt: BASE_TIME + 60_000,
    costUsd: 0.12,
    totalDuration: 60_000,
  }
}

// Hermetic replay options: a cache file that does not exist and an explicit
// version, so no real user cache is read and no CLI version probe is spawned.
function replayOptions(root) {
  return {
    cliVersion: 'test-version',
    contextWindowCacheFile: path.join(root, 'context-windows.json'),
  }
}

function userMessage(uuid, seconds, text) {
  return {
    type: 'user',
    uuid,
    timestamp: iso(seconds),
    sessionId: SESSION_ID,
    message: { role: 'user', content: [{ type: 'text', text }] },
  }
}

function assistantMessage(uuid, seconds, text) {
  return {
    type: 'assistant',
    uuid,
    timestamp: iso(seconds),
    sessionId: SESSION_ID,
    message: { role: 'assistant', content: [{ type: 'text', text }] },
  }
}

function compactBoundary(uuid, seconds) {
  return {
    type: 'system',
    subtype: 'compact_boundary',
    content: 'Conversation compacted',
    compactMetadata: COMPACT_METADATA,
    uuid,
    timestamp: iso(seconds),
    sessionId: SESSION_ID,
  }
}

function boundaryRows(events) {
  return events.filter(
    (entry) =>
      entry.event.type === 'system' && entry.event.subtype === 'compact_boundary',
  )
}

test('a reload keeps the compact boundary in order with its metadata intact', async () => {
  const { root, filePath } = tempSession([
    userMessage('u1', 0, 'first prompt'),
    assistantMessage('a1', 10, 'first answer'),
    compactBoundary('compact-1', 20),
    userMessage('u2', 30, 'second prompt'),
    assistantMessage('a2', 40, 'second answer'),
  ])

  try {
    const loaded = await loadSession(sessionEntry(filePath), replayOptions(root))

    assert.equal(loaded.truncated, false)
    assert.equal(loaded.dropped, 0)
    assert.deepEqual(
      loaded.events.map((entry) => entry.event.uuid),
      ['u1', 'a1', 'compact-1', 'u2', 'a2', `imported-result-${SESSION_ID}`],
    )

    assert.equal(boundaryRows(loaded.events).length, 1)
    // Found by its uuid, so its type and subtype are what the loader kept.
    const row = loaded.events.find((entry) => entry.event.uuid === 'compact-1')
    const boundary = row?.event
    assert.equal(boundary.type, 'system')
    assert.equal(boundary.subtype, 'compact_boundary')
    assert.equal(boundary.content, 'Conversation compacted')
    assert.equal(boundary.timestamp, iso(20))
    assert.equal(boundary.sessionId, SESSION_ID)
    assert.deepEqual(boundary.compactMetadata, COMPACT_METADATA)

    // The seam uses the event's real timestamp on the replay clock.
    assert.equal(row?.t, 20_000)

    // Trimming slices the combined list from the front; a boundary in the
    // retained tail survives like any other transcript entry.
    const trimmed = await loadSession(sessionEntry(filePath), {
      ...replayOptions(root),
      maxEvents: 4,
    })
    assert.equal(trimmed.dropped, 2)
    assert.equal(boundaryRows(trimmed.events).length, 1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('system status, informational and raw task rows are still dropped', async () => {
  const { root, filePath } = tempSession([
    userMessage('u1', 0, 'prompt'),
    {
      type: 'system',
      subtype: 'status',
      status: 'requesting',
      uuid: 'system-status',
      timestamp: iso(5),
      sessionId: SESSION_ID,
    },
    {
      type: 'system',
      subtype: 'informational',
      level: 'info',
      content: 'not transcript',
      uuid: 'system-informational',
      timestamp: iso(6),
      sessionId: SESSION_ID,
    },
    {
      type: 'system',
      subtype: 'task_started',
      task_id: 'raw-task',
      tool_use_id: 'toolu-raw',
      uuid: 'system-task-started',
      timestamp: iso(7),
      sessionId: SESSION_ID,
    },
    {
      type: 'system',
      subtype: 'task_notification',
      task_id: 'raw-task',
      status: 'completed',
      uuid: 'system-task-notification',
      timestamp: iso(8),
      sessionId: SESSION_ID,
    },
    assistantMessage('a1', 10, 'answer'),
    compactBoundary('compact-1', 15),
    userMessage('u2', 20, 'next prompt'),
  ])

  try {
    const loaded = await loadSession(sessionEntry(filePath), replayOptions(root))
    const uuids = loaded.events.map((entry) => entry.event.uuid)
    for (const dropped of [
      'system-status',
      'system-informational',
      'system-task-started',
      'system-task-notification',
    ]) {
      assert.equal(uuids.includes(dropped), false, `${dropped} should stay internal`)
    }

    const systemRows = loaded.events.filter((entry) => entry.event.type === 'system')
    assert.deepEqual(
      systemRows.map((entry) => entry.event.subtype),
      ['compact_boundary'],
    )
    assert.deepEqual(
      loaded.events.map((entry) => entry.event.uuid),
      ['u1', 'a1', 'compact-1', 'u2', `imported-result-${SESSION_ID}`],
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('boundaries sort by timestamp before and after messages, not file order', async () => {
  const { root, filePath } = tempSession([
    assistantMessage('a-late', 40, 'message written first'),
    compactBoundary('compact-early', 10),
    userMessage('u-early', 0, 'earliest prompt'),
    compactBoundary('compact-late', 50),
  ])

  try {
    const loaded = await loadSession(sessionEntry(filePath), replayOptions(root))
    assert.deepEqual(
      loaded.events.map((entry) => entry.event.uuid),
      [
        'u-early',
        'compact-early',
        'a-late',
        'compact-late',
        `imported-result-${SESSION_ID}`,
      ],
    )

    const times = loaded.events.map((entry) => entry.t)
    assert.deepEqual(times, [0, 10_000, 40_000, 50_000, 50_001])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('loading twice and merging dedupes the boundary by uuid', async () => {
  const { root, filePath } = tempSession([
    userMessage('u1', 0, 'prompt'),
    compactBoundary('compact-1', 10),
    assistantMessage('a1', 20, 'answer'),
  ])

  try {
    const first = await loadSession(sessionEntry(filePath), replayOptions(root))
    const second = await loadSession(sessionEntry(filePath), replayOptions(root))

    assert.equal(boundaryRows(first.events).length, 1)
    assert.equal(boundaryRows(second.events).length, 1)
    assert.equal(
      boundaryRows(first.events)[0].event.uuid,
      boundaryRows(second.events)[0].event.uuid,
    )

    const mergedDisk = mergeHistory([...first.events, ...second.events], [])
    assert.equal(boundaryRows(mergedDisk).length, 1)
    assert.equal(mergedDisk.length, first.events.length)

    const mergedLive = mergeHistory(first.events, second.events)
    assert.equal(boundaryRows(mergedLive).length, 1)
    assert.equal(mergedLive.length, first.events.length)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('synthetic task metadata still works alongside a boundary', async () => {
  const usageText =
    'done <usage>subagent_tokens: 123 tool_uses: 4 duration_ms: 5678</usage>'
  const { root, filePath } = tempSession(
    [
      userMessage('u1', 0, 'delegate this'),
      {
        type: 'user',
        uuid: 'tool-result-1',
        timestamp: iso(10),
        sessionId: SESSION_ID,
        message: {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'toolu_1',
              content: [{ type: 'text', text: usageText }],
            },
          ],
        },
      },
      compactBoundary('compact-1', 30),
      assistantMessage('a1', 40, 'after compaction'),
    ],
    'main',
  )

  try {
    const subagentsDir = path.join(root, 'main', 'subagents')
    mkdirSync(subagentsDir, { recursive: true })
    writeFileSync(
      path.join(subagentsDir, 'agent-abc.meta.json'),
      JSON.stringify({
        toolUseId: 'toolu_1',
        description: 'Trace the seam',
        agentType: 'Explore',
        spawnDepth: 1,
        requestShape: 'background',
      }),
    )
    writeFileSync(
      path.join(subagentsDir, 'agent-abc.jsonl'),
      `${[
        userMessage('child-u1', 12, 'Trace the seam'),
        assistantMessage('child-a1', 20, 'The seam is at 12:00.'),
      ]
        .map((line) => JSON.stringify(line))
        .join('\n')}\n`,
    )

    const loaded = await loadSession(sessionEntry(filePath), replayOptions(root))
    const byUuid = new Map(loaded.events.map((entry) => [entry.event.uuid, entry.event]))

    assert.equal(byUuid.get('imported-task-start-abc')?.subtype, 'task_started')
    assert.equal(byUuid.get('imported-task-notification-abc')?.subtype, 'task_notification')
    assert.deepEqual(byUuid.get('imported-task-notification-abc')?.usage, {
      total_tokens: 123,
      tool_uses: 4,
      duration_ms: 5678,
    })

    assert.equal(boundaryRows(loaded.events).length, 1)
    const notificationIndex = loaded.events.findIndex(
      (entry) => entry.event.uuid === 'imported-task-notification-abc',
    )
    const boundaryIndex = loaded.events.findIndex(
      (entry) => entry.event.uuid === 'compact-1',
    )
    assert.ok(notificationIndex >= 0 && notificationIndex < boundaryIndex)

    // Only the boundary and the two synthetic task rows are system transcript.
    assert.deepEqual(
      loaded.events
        .filter((entry) => entry.event.type === 'system')
        .map((entry) => entry.event.subtype)
        .sort(),
      ['compact_boundary', 'task_notification', 'task_started'],
    )
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
