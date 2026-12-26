// Storybook and mock gallery in a real browser: no request can leave the page,
// every store action is the local one, and the reader's own storage stays as
// it was. The dev server behind these pages has the real session API, so a
// route in front of it records and aborts whatever gets past the guard.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { watchPage } from './helpers/page-watch.mjs'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { ACTION_CALLS, stateFor } from './fixture-actions.mjs'

const PAGES = {
  storybook: '?storybook=1',
  embed: '?storybook=1&embed=composites/composer',
  mock: '?mock=1',
}

const STORED = {
  'skein.settings': JSON.stringify({ defaultCwd: 'D:\\work', defaultEffort: 'max' }),
  'skein.lastCwd': 'D:\\work\\last',
  'skein.queues.v1.s1': JSON.stringify([{ id: 'q1', text: 'mine', createdAt: 1, state: 'queued' }]),
  'skein.draft.v1.s1': 'half a prompt',
}

let harness

before(async (t) => {
  harness = await startUiHarness(t, 'fixture pages')
})
after(() => harness?.close())

/** A page with seeded storage, behind the route that catches escapes. */
async function openPage(t, search) {
  const context = await harness.browser.newContext({ viewport: { width: 1440, height: 900 } })
  t.after(() => context.close())
  const escaped = []
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    const local = url.origin === new URL(harness.baseUrl).origin
    if (local && !url.pathname.startsWith('/api')) return route.continue()
    if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue()
    escaped.push(`${route.request().method()} ${url.href}`)
    return route.abort()
  })
  const page = await context.newPage()
  page.on('websocket', (socket) => {
    if (!socket.url().includes('?token=')) escaped.push(`WS ${socket.url()}`)
  })
  // Console errors and page errors fail the test (the shared watcher); the
  // route above records the requests.
  watchPage(t, page)
  // A static file of the same origin, so the keys exist before the app loads.
  await page.goto(`${harness.baseUrl}src/assets/favicon-16.png`)
  await page.evaluate((stored) => {
    for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value)
  }, STORED)
  await page.goto(harness.baseUrl + search)
  await page.waitForSelector('#root > *')
  await page.waitForLoadState('load')
  return { page, escaped }
}

const blocked = (page) =>
  page.evaluate(async () => {
    const guard = await import('/src/fixture-kit/network-guard.ts')
    return guard.blockedRequests().map((item) => `${item.channel} ${item.method} ${item.url}`)
  })

const storage = (page) => page.evaluate(() => ({ ...localStorage }))

/** Try one channel; returns what it threw, or 'open' when it got through. */
function probe(page, channel, url) {
  return page.evaluate(
    async ([name, target]) => {
      const attempts = {
        fetch: () => fetch(target, { method: 'POST' }),
        'fetch(Request)': () => fetch(new Request(target)),
        XMLHttpRequest: () => {
          const request = new XMLHttpRequest()
          request.open('GET', target)
          request.send()
        },
        EventSource: () => new EventSource(target).close(),
        WebSocket: () => new WebSocket(target.replace(/^http/, 'ws')).close(),
        sendBeacon: () => navigator.sendBeacon(target, 'x'),
      }
      try {
        await attempts[name]()
        return 'open'
      } catch (error) {
        return error.message
      }
    },
    [channel, url],
  )
}

const CHANNELS = ['fetch', 'fetch(Request)', 'XMLHttpRequest', 'EventSource', 'WebSocket', 'sendBeacon']

for (const [name, search] of Object.entries(PAGES)) {
  test(`${name}: every channel is blocked for the API and for another host`, async (t) => {
    const { page, escaped } = await openPage(t, search)
    assert.deepEqual(await blocked(page), [], 'the page itself asked for something')

    const targets = [
      `${harness.baseUrl}api/fixture-guard-probe`,
      'http://fixture-guard.invalid/probe',
    ]
    for (const channel of CHANNELS) {
      for (const target of targets) {
        assert.match(
          await probe(page, channel, target),
          /fixture network guard: blocked/,
          `${channel} ${target}`,
        )
      }
    }
    assert.equal((await blocked(page)).length, CHANNELS.length * targets.length)

    // A file of the app that is not an asset, and a write to an asset path.
    const other = await page.evaluate(() =>
      Promise.allSettled([
        fetch('/index.html'),
        fetch('/src/assets/favicon-16.png', { method: 'DELETE' }),
        fetch('/src/assets/../../api/fixture-guard-probe'),
      ]).then((results) => results.map((result) => result.status)),
    )
    assert.deepEqual(other, ['rejected', 'rejected', 'rejected'])

    // What has to work: the page's own assets and data URLs.
    const allowed = await page.evaluate(() =>
      Promise.all(
        ['/src/assets/favicon-16.png', 'data:text/plain,ok'].map((url) =>
          fetch(url).then((response) => response.ok),
        ),
      ),
    )
    assert.deepEqual(allowed, [true, true])
    assert.deepEqual(escaped, [])
  })

  test(`${name}: no store action is the server's, and none sends a request`, async (t) => {
    const { page, escaped } = await openPage(t, search)
    const states = Object.fromEntries(
      Object.keys(ACTION_CALLS).map((action) => [action, stateFor(action)]),
    )
    const live = await page.evaluate(
      async ([calls, seeds]) => {
        const { useSessionsStore: store } = await import('/src/sessions.ts')
        const { useModelsStore: models } = await import('/src/models.ts')
        const install = await import('/src/fixture-kit/store/install.ts')
        const real = []
        for (const action of Object.keys(install.SESSION_STUBS)) {
          if (store.getState()[action] === store.getInitialState()[action]) real.push(action)
        }
        for (const action of Object.keys(install.MODEL_STUBS)) {
          if (models.getState()[action] === models.getInitialState()[action]) real.push(action)
          await models.getState()[action]()
        }
        for (const [action, args] of Object.entries(calls)) {
          store.setState(seeds[action])
          const done = Promise.resolve(store.getState()[action](...args)).catch(() => {})
          // On to the next once this one has settled, or a frame has passed.
          await Promise.race([done, new Promise(requestAnimationFrame)])
        }
        return real
      },
      [ACTION_CALLS, states],
    )
    assert.deepEqual(live, [], 'real server actions left in the store')
    assert.deepEqual(await blocked(page), [], 'an action got as far as the guard')
    assert.deepEqual(escaped, [])
  })
}

/** Click every control of the page body once; controls come and go. */
const clickThrough = (page, root) =>
  page.evaluate(async (selector) => {
    const done = new WeakSet()
    let clicks = 0
    for (let round = 0; round < 60; round += 1) {
      const next = [...document.querySelectorAll(`${selector} :is(button, summary, [role="option"])`)].find(
        (node) => !done.has(node) && !node.disabled && node.checkVisibility(),
      )
      if (!next) break
      done.add(next)
      next.click()
      clicks += 1
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }
    return clicks
  }, root)

test('storybook: clicking through every story leaves localStorage alone', async (t) => {
  const { page, escaped } = await openPage(t, PAGES.storybook)
  const routes = await page.evaluate(async () => {
    const { STORIES } = await import('/src/storybook/stories/index.ts')
    return STORIES.map((story) => `#/${story.level}/${story.id}`)
  })
  let clicks = 0
  for (const route of routes) {
    await page.evaluate((hash) => {
      window.location.hash = hash
    }, route)
    // The story is shown once its entry in the navigation is the current page.
    await page.waitForFunction(
      (hash) =>
        document.querySelector('.sb-nav-story[aria-current="page"]')?.getAttribute('href')?.endsWith(hash) &&
        document.querySelector('.sb-live'),
      route,
    )
    clicks += await clickThrough(page, '.sb-live')
  }
  t.diagnostic(`${routes.length} stories, ${clicks} clicks, blocked: ${JSON.stringify(await blocked(page))}`)
  assert.ok(clicks > routes.length)
  assert.deepEqual(await storage(page), STORED)
  assert.deepEqual(escaped, [])
})

test('mock gallery: clicking through every scenario leaves localStorage alone', async (t) => {
  const { page, escaped } = await openPage(t, PAGES.mock)
  const titles = await page.evaluate(async () => {
    const { MOCK_SCENARIOS } = await import('/src/fixture-kit/scenarios/index.ts')
    return MOCK_SCENARIOS.map((scenario) => scenario.title)
  })
  let clicks = 0
  for (const title of titles) {
    // The session header's rail button hides the list of scenarios.
    if (!(await page.locator('.mock-rail').isVisible())) {
      await page.goto(harness.baseUrl + PAGES.mock)
    }
    await page
      .locator('.mock-rail button')
      .filter({ has: page.locator('.mock-scenario-title', { hasText: title }) })
      .first()
      .click()
    clicks += await clickThrough(page, '.mock-canvas')
  }
  t.diagnostic(`${titles.length} scenarios, ${clicks} clicks, blocked: ${JSON.stringify(await blocked(page))}`)
  assert.ok(clicks > titles.length)
  assert.deepEqual(await storage(page), STORED)
  assert.deepEqual(escaped, [])
})

test('a scenario is seeded, stepped and replaced without leftovers', async (t) => {
  const { page } = await openPage(t, PAGES.mock)
  const result = await page.evaluate(async () => {
    const { useSessionsStore: store, writeComposerDraft, readComposerDraft } = await import('/src/sessions.ts')
    const { seedScenario } = await import('/src/fixture-kit/scenario.ts')
    const { sessionMeta } = await import('/src/fixture-kit/workspace.ts')
    const { eventBuilders, text } = await import('/src/fixture-kit/events.ts')
    const { user, assistant } = eventBuilders('probe')
    const view = (id) => {
      const state = store.getState()
      return {
        ids: state.sessions.map((session) => session.id),
        status: state.states[id]?.status,
        events: state.loaded[id]?.events.length,
        compaction: state.compactions[id]?.phase ?? null,
      }
    }
    const first = seedScenario({
      sessions: [{ meta: sessionMeta({ id: 'one', title: 'One', status: 'working' }), events: [user('go')] }],
      selectedId: 'one',
      steps: [
        {
          sessions: {
            one: {
              append: [assistant([text('done')])],
              status: 'active',
              compaction: { phase: 'done', queued: false, at: 0, metadata: null },
            },
          },
        },
      ],
    })
    const seeded = view('one')
    const before = store.getState().loaded.one.events[0]
    const advanced = [first.advance(), first.advance(), first.step]
    const stepped = view('one')
    const kept = store.getState().loaded.one.events[0] === before
    first.reset()
    const reset = [view('one'), first.step]
    writeComposerDraft('one', 'left over')
    const second = seedScenario({ sessions: [{ meta: sessionMeta({ id: 'two', title: 'Two' }) }] })
    return {
      seeded,
      advanced,
      stepped,
      kept,
      reset,
      second: view('one'),
      secondIds: view('two').ids,
      draft: readComposerDraft('one'),
      stale: first.advance(),
      steps: second.steps,
    }
  })
  const seeded = { ids: ['one'], status: 'working', events: 1, compaction: null }
  assert.deepEqual(result.seeded, seeded)
  assert.deepEqual(result.advanced, [true, false, 1])
  assert.deepEqual(result.stepped, { ids: ['one'], status: 'active', events: 2, compaction: 'done' })
  assert.equal(result.kept, true)
  assert.deepEqual(result.reset, [seeded, 0])
  assert.deepEqual(result.secondIds, ['two'])
  assert.equal(result.second.events, undefined)
  assert.equal(result.draft, '')
  assert.equal(result.stale, false)
  assert.equal(result.steps, 0)
})

test('the dictation seed never reaches the microphone', async (t) => {
  const { page } = await openPage(t, PAGES.storybook)
  const result = await page.evaluate(async () => {
    const { STT_STATUS, seedSttBridge } = await import('/src/fixture-kit/stt-bridge.ts')
    const absent = window.skeinStt
    const unseed = seedSttBridge(STT_STATUS.missing)
    const bridge = window.skeinStt
    const seen = []
    const stop = bridge.onModelProgress((event) => seen.push(event.phase))
    const before = (await bridge.available()).install
    await bridge.downloadModel()
    const after = (await bridge.available()).install
    stop()
    await bridge.deleteModel()
    const start = await bridge.start({})
    unseed()
    return { before, after, seen, started: start.ok, restored: window.skeinStt === absent }
  })
  assert.deepEqual(result, {
    before: 'idle',
    after: 'ready',
    seen: ['ready'],
    started: false,
    restored: true,
  })
})

test('the dictation seed refuses to run over a bridge it cannot replace', async (t) => {
  const { page } = await openPage(t, PAGES.storybook)
  const message = await page.evaluate(async () => {
    const { seedSttBridge } = await import('/src/fixture-kit/stt-bridge.ts')
    // What contextBridge does in the desktop app.
    Object.defineProperty(window, 'skeinStt', { value: {}, writable: false, configurable: false })
    try {
      seedSttBridge()
      return 'seeded'
    } catch (error) {
      return error.message
    }
  })
  assert.match(message, /cannot be replaced/)
})
