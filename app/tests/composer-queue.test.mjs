import test from 'node:test'
import assert from 'node:assert/strict'
import { SESSION, chipNames, field, pasteFiles, png, waitForState } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames, settle } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

// The queue on the live route: editing a row gives nothing up, a row stays the
// same element in every group, and the groups keep their own hover area. The
// session is told to be working, so nothing is sent; `/send` is never reached.
// The card is opened with `/`, so no press in it keeps the focus there for a while.

const ui = useFixtureBrowser()

const text = (id) => `prompt ${id}`
const row = (id, extra = {}) => ({ id, text: text(id), createdAt: 1, state: 'queued', ...extra })
const paused = (id, extra) => row(id, { paused: true, ...extra })
const failed = (id) => row(id, { state: 'failed', error: 'no' })

const setQueue = (page, queue) =>
  page.evaluate(
    async ([id, items]) => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      useSessionsStore.setState({ queues: { [id]: items } })
    },
    [SESSION, queue],
  )
const queueOf = (page) =>
  page.evaluate(async (id) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    return (useSessionsStore.getState().queues[id] ?? []).map((item) => [
      item.text, item.paused ? 'paused' : item.state, item.attachments ?? [],
    ])
  }, SESSION)

/** The session is at work with this queue, the composer is open. */
async function open(t, queue, options) {
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${SESSION}`, options)
  await waitForState(page, 'compact')
  await page.route('**/api/sessions/*/settings', (route) =>
    route.fulfill({ json: { applied: { model: null, effort: null } } }),
  )
  await page.evaluate(async (id) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    useSessionsStore.setState({
      states: { [id]: { sessionId: id, status: 'working', requesting: true, revision: 1, updatedAt: 1, stderr: [] } },
    })
  }, SESSION)
  await setQueue(page, queue)
  await page.keyboard.press('/')
  await waitForState(page, 'expanded')
  return page
}

/** Upload files of these names as an earlier prompt did; returns their ids. */
const upload = (page, names) =>
  page.evaluate(async (list) => {
    const { uploadAttachment } = await import('/src/attachments.ts')
    const ids = []
    for (const name of list) {
      ids.push((await uploadAttachment(new File(['x'], name, { type: 'text/plain' }))).id)
    }
    return ids
  }, names)

const ready = (page, count) =>
  page.waitForFunction((n) => document.querySelectorAll('.composer-card .attachment-chip.is-ready').length === n, count)
const edit = (page, id, prompt = text(id)) => page.getByRole('button', { name: new RegExp(`^Edit queued .*: ${prompt}$`) })
const rowsOn = (page) => page.locator('.composer-queue-row .composer-queue-text').allTextContents()
/** Hover the rows and press Edit on row `id`; the field then holds its prompt. */
async function editRow(page, id, prompt = text(id)) {
  await page.locator('.composer-queue-text').first().hover()
  await edit(page, id, prompt).click()
  await page.waitForFunction((wanted) => document.querySelector('.composer-input').value === wanted, prompt)
}
/** Load the page again and open the card with `/`. */
async function reopen(page) {
  await page.reload()
  await waitForState(page, 'compact')
  await page.keyboard.press('/')
  await waitForState(page, 'expanded')
}

test('editing a row saves what the field holds and brings its files back', async (t) => {
  const page = await open(t, [])
  const removed = []
  page.on('request', (request) => request.method() === 'DELETE' && removed.push(request.url()))
  const ids = await upload(page, ['plan.txt', 'notes.txt'])
  await setQueue(page, [row('a', { attachments: ids }), row('b'), failed('f'), paused('p')])
  await field(page).click()
  await page.keyboard.type('half typed')
  await pasteFiles(page, [png('mine.png', 2000)])
  await ready(page, 1)
  await editRow(page, 'a')

  assert.deepEqual(await chipNames(page), ['plan.txt', 'notes.txt'])
  const queue = await queueOf(page)
  assert.deepEqual(
    queue.map(([prompt, group, files]) => [prompt, group, files.length]),
    [['prompt b', 'queued', 0], ['prompt f', 'failed', 0], ['prompt p', 'paused', 0], ['half typed', 'paused', 1]],
  )
  assert.equal(await page.evaluate(() => document.activeElement.className), 'composer-input')
  // Already stored: a crash right now loses neither prompt.
  assert.equal(await page.evaluate((id) => localStorage.getItem(`skein.draft.v1.${id}`), SESSION), 'prompt a')

  // The edited prompt goes out with the files it had.
  await page.keyboard.type(' again')
  await page.keyboard.press('Control+Enter')
  await page.waitForFunction(() => document.querySelector('.composer-input').value === '')
  assert.deepEqual((await queueOf(page))[1], ['prompt a again', 'queued', ids])
  assert.deepEqual(removed, [], 'no file was deleted')

  // After a reload (the failed row holds the queue) its files come back as ready chips.
  await reopen(page)
  await editRow(page, 'a', 'prompt a again')
  await ready(page, 2)
  assert.equal(await page.locator('.composer-card .attachment-chip:not(.is-ready)').count(), 0, 'every chip is ready')
  assert.deepEqual(await chipNames(page), ['plan.txt', 'notes.txt'])
})

test('files alone are saved too; an empty field saves nothing', async (t) => {
  const page = await open(t, [row('a'), row('b'), paused('p')])
  await pasteFiles(page, [png('one.png', 2000), png('two.png', 3000)])
  await ready(page, 2)
  await editRow(page, 'a')
  assert.deepEqual(await chipNames(page), [])
  assert.deepEqual(await rowsOn(page), ['prompt b', 'prompt p', 'one.png, two.png'])
  assert.deepEqual((await queueOf(page)).at(-1).slice(0, 2), ['', 'paused'])
  assert.equal(await page.getByRole('button', { name: /^Cancel queued message 3: one\.png, two\.png$/ }).count(), 1)

  await field(page).fill('   ')
  await editRow(page, 'b')
  assert.deepEqual(await rowsOn(page), ['prompt p', 'one.png, two.png'])

  // After a reload the row is there with its files; the server names them again.
  await reopen(page)
  await page.locator('.composer-queue-text', { hasText: 'one.png, two.png' }).waitFor()
  assert.deepEqual(await rowsOn(page), ['prompt p', 'one.png, two.png'])
  assert.equal((await queueOf(page)).at(-1)[2].length, 2)
})

test('while a file uploads or has failed, edit does nothing and says why', async (t) => {
  const page = await open(t, [row('a'), paused('p')])
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  await page.route('**/api/sessions/attachments', async (route) => {
    await gate
    await route.fulfill({ status: 200, json: { error: 'no id' } })
  })
  await field(page).click()
  await page.keyboard.type('half typed')
  await pasteFiles(page, [png('slow.png', 2000)])
  const check = async (reason) => {
    await page.locator('.composer-queue-text').first().hover()
    await edit(page, 'a').hover()
    const tip = page.locator('[role="tooltip"]')
    await tip.filter({ hasText: 'Not editable yet' }).waitFor()
    assert.equal(await tip.textContent(), reason)
    assert.equal(await edit(page, 'a').getAttribute('aria-disabled'), 'true')
    await edit(page, 'a').click({ force: true })
    // An edit would have filled the field before the next two frames.
    await frames(page)
    assert.equal(await field(page).inputValue(), 'half typed')
    assert.deepEqual(await rowsOn(page), ['prompt a', 'prompt p'])
    // The edit in place does not touch the field.
    assert.equal(await page.getByRole('button', { name: /^Edit paused/ }).getAttribute('aria-disabled'), null)
    await page.mouse.move(2, 2)
  }
  await check('Not editable yet · Wait for uploads to finish')
  release()
  await page.locator('.attachment-chip.is-error').waitFor()
  await check('Not editable yet · Remove the failed attachment first')
})

test('a row is the same element when it is paused, resumed and fails', async (t) => {
  const page = await open(t, [row('a'), row('b'), failed('f'), paused('p')])
  await page.evaluate(() => {
    window.rows = [...document.querySelectorAll('.composer-queue-row')]
  })
  /** The rows as shown, by their place at the start, with their group. */
  const shown = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.composer-queue-row')].map(
        (node) => `${window.rows.indexOf(node)}:${node.dataset.group}`,
      ),
    )
  const focused = () => page.evaluate(() => document.activeElement.getAttribute('aria-label'))
  await page.getByRole('button', { name: /^Pause queued message 1/ }).focus()
  await page.keyboard.press('Enter')
  assert.deepEqual(await shown(), ['1:runnable', '2:failed', '3:paused', '0:paused'])
  assert.match(await focused(), /^Resume paused message 4 .*prompt a$/)
  await page.keyboard.press('Enter')
  assert.deepEqual(await shown(), ['1:runnable', '0:runnable', '2:failed', '3:paused'])
  assert.match(await focused(), /^Pause queued message 2 .*prompt a$/)

  // It is sent and refused while the focus is on it: the focus is not lost.
  await setQueue(page, [row('a', { state: 'sending' }), row('b'), failed('f'), paused('p')])
  await page.waitForFunction(() => document.activeElement?.className === 'composer-queue-toggle')
  await setQueue(page, [row('b'), failed('f'), failed('a'), paused('p')])
  assert.deepEqual(await shown(), ['1:runnable', '2:failed', '0:failed', '3:paused'])

  // The same when its row goes away. Once the focus has left the rows, a later
  // change does not pull it back. (Nothing pressed the card, so the composer
  // does not take a dropped focus back either.)
  await page.getByRole('button', { name: /^Pause queued message 1/ }).focus()
  await setQueue(page, [failed('f'), failed('a'), paused('p')])
  await page.waitForFunction(() => document.activeElement?.className === 'composer-queue-toggle')
  await page.evaluate(() => document.activeElement.blur())
  await setQueue(page, [failed('a'), paused('p')])
  await page.waitForFunction(() => document.querySelectorAll('.composer-queue-row').length === 2)
  await frames(page)
  const active = () => document.activeElement.className || document.activeElement.tagName
  assert.equal(await page.evaluate(active), 'BODY')
})

/** Runs in the page: row boxes, and per group the widths of grip, pause, actions and cancel of its first row (all four, or it throws). */
const layout = () => ({
  rows: [...document.querySelectorAll('.composer-queue-row')].map((node) => {
    const { x, y, width, height } = node.getBoundingClientRect()
    return { x, y, width, height }
  }),
  actions: ['runnable', 'paused'].map((name) =>
    ['grip', 'pause', 'actions', 'cancel'].map((part) => {
      const node = document.querySelector(`[data-group="${name}"] .composer-queue-${part}`)
      if (!node) throw new Error(`the ${name} row has no ${part}`)
      return node.offsetWidth
    }),
  ),
})

for (const width of [1440, 800, 480]) {
  test(`three groups, each with one hover area that includes the gaps, rows keep their box, at ${width}`, async (t) => {
    const page = await open(t, [row('a'), row('b'), failed('f'), failed('g'), paused('p'), paused('q')], { width })
    const cdp = await page.context().newCDPSession(page)
    const { nodes } = await cdp.send('Accessibility.getFullAXTree')
    const groups = nodes
      .filter((node) => node.role?.value === 'group' && /queued messages$/.test(node.name?.value ?? ''))
      .map((node) => [node.name.value, node.childIds.length])
    assert.deepEqual(groups, [
      ['Runnable queued messages', 2], ['Failed queued messages', 2], ['Paused queued messages', 2],
    ])

    await page.mouse.move(2, 2)
    const rest = await settle(page, layout)
    const boxes = rest.rows
    assert.equal(await page.locator('.composer-queue-row').count(), 6, 'one row per prompt')
    assert.ok(boxes.every(({ height }) => height === 30), 'rows are 30px high')
    assert.ok(boxes.every(({ y, height }, i) => i === 0 || Math.abs(y - boxes[i - 1].y - height - 4) < 0.01))
    assert.deepEqual(rest.actions, [[0, 0, 0, 0], [0, 0, 0, 0]], 'nothing takes room at rest')
    /** Runs in the page: groups whose cancel buttons have a width, and whether that is all of them. */
    const open3 = () =>
      ['runnable', 'failed', 'paused'].filter((name) => {
        const all = [...document.querySelectorAll(`[data-group="${name}"] .composer-queue-cancel`)]
        return all.length === 2 && all.every((node) => node.offsetWidth === 20)
      })
    const at = async (y, x = boxes[0].x + 60) => {
      await page.mouse.move(x, y)
      return settle(page, open3)
    }
    assert.deepEqual(await page.evaluate(open3), [])
    const gapBelow = (index) => boxes[index].y + 30 + 2
    const seen = []
    for (const y of [boxes[0].y + 15, gapBelow(0), gapBelow(1), gapBelow(2), gapBelow(3)]) {
      seen.push(...(await at(y)))
    }
    assert.deepEqual(seen, ['runnable', 'runnable', 'failed', 'failed', 'paused'])
    assert.deepEqual(await at(gapBelow(0), boxes[0].x + 0.4), ['runnable'], 'also at the very edge')
    const hover = await settle(page, layout)
    assert.deepEqual(hover.rows, rest.rows, 'the rows keep their box')
    assert.deepEqual(hover.actions, [[16, 20, 20, 20], [0, 0, 0, 0]], 'only the hovered group')
    // Five rows are in view; the sixth is one row further down.
    const scrolled = await page.locator('.composer-queue-list').evaluate((list) => {
      list.scrollTop = 34
      return list.scrollTop
    })
    assert.deepEqual(await at(gapBelow(4) - scrolled), ['paused'])
    assert.deepEqual(await at(boxes[5].y + 15 - scrolled), ['paused'])
    const head = await page.locator('.composer-queue-head').boundingBox()
    assert.deepEqual(await at(head.y + head.height / 2), [], 'the header shows none')
  })
}

test('an ended process says why its prompts wait, and when they go', async (t) => {
  const page = await open(t, [row('a'), paused('p')])
  const summary = page.locator('.composer-queue-summary')
  await page.evaluate(async (id) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    const { handleMessage } = await import('/src/sessions/messages.ts')
    const state = { ...useSessionsStore.getState().states[id], status: 'exited', requesting: false, revision: 2 }
    handleMessage(useSessionsStore, JSON.stringify({ kind: 'state', state }))
  }, SESSION)
  assert.equal(
    await page.locator('.composer-queue-notice').textContent(),
    "Claude's process ended · 2 prompts wait until you send or resume one",
  )
  assert.deepEqual(await rowsOn(page), ['prompt a', 'prompt p'])
  await setQueue(page, [row('a')])
  assert.equal(await summary.textContent(), '1 queued · waits for your next prompt')
})

/** Runs in the page: the width each row of `name` gives to `button` (or to the actions around it). */
const widthOf = ([name, button]) =>
  [...document.querySelectorAll(`[data-group="${name}"] .composer-queue-${button}`)].map(
    (node) => (node.parentElement.classList.contains('composer-queue-actions') ? node.parentElement : node).offsetWidth,
  )
const widths = (page, group, action) => settle(page, widthOf, [group, action])

for (const width of [1440, 480]) {
  test(`the queue head says what the rows wait for, uncut at ${width}`, async (t) => {
    const page = await open(t, [row('a'), failed('f')], { width })
    const summary = page.locator('.composer-queue-summary')
    const reads = async (text) => {
      await summary.filter({ hasText: text }).waitFor()
      assert.equal(await summary.textContent(), text)
      assert.ok(await summary.evaluate((node) => node.scrollWidth <= node.clientWidth), 'uncut')
    }
    await reads('1 queued · waits for the failed prompt')
    await setQueue(page, [row('a'), failed('f'), failed('g'), paused('p')])
    await reads('1 queued · 1 paused · waits for the failed prompts')
    await setQueue(page, [row('a')])
    await reads('1 queued · runs after the current turn')
    await page.evaluate(async (id) => {
      const { useSessionsStore } = await import('/src/sessions.ts')
      const { states } = useSessionsStore.getState()
      useSessionsStore.setState({ states: { [id]: { ...states[id], stopping: true } } })
    }, SESSION)
    await reads('1 queued · waits for your next prompt')
  })
}

test('a failed row has edit, revealed with retry and cancel by hover and by focus', async (t) => {
  const page = await open(t, [row('a'), failed('f'), failed('g'), paused('p')])
  await page.mouse.move(2, 2)
  assert.deepEqual(await widths(page, 'failed', 'edit'), [0, 0], 'no width at rest')
  assert.deepEqual(await widths(page, 'runnable', 'edit'), [0])

  const failedRow = page.locator('[data-group="failed"] .composer-queue-text').first()
  await failedRow.hover()
  assert.deepEqual(await widths(page, 'failed', 'edit'), [20, 20])
  const shown = await page.evaluate(() =>
    [...document.querySelectorAll('[data-group="failed"]')].map((node) =>
      [...node.querySelectorAll('button')].map((button) => button.className.replace('composer-queue-', '')),
    ),
  )
  assert.deepEqual(shown, [['edit', 'retry', 'cancel'], ['edit', 'retry', 'cancel']])
  assert.ok((await widths(page, 'failed', 'retry')).every((width) => width > 0))
  assert.deepEqual(await widths(page, 'runnable', 'edit'), [0], 'only the hovered group')
  assert.deepEqual(await widths(page, 'paused', 'edit'), [0])

  await page.mouse.move(2, 2)
  assert.deepEqual(await widths(page, 'failed', 'edit'), [0, 0])
  await page.getByRole('button', { name: /^Retry queued message 2/ }).focus()
  assert.deepEqual(await widths(page, 'failed', 'edit'), [20, 20], 'keyboard focus reveals it too')
})

test('a narrow failed row still says why: the reason is in the tooltip of its prompt', async (t) => {
  const page = await open(t, [row('a'), failed('f')], { width: 480 })
  assert.equal(await page.locator('.composer-queue-error').isVisible(), false)
  const tip = page.locator('[role="tooltip"]')
  await page.locator('[data-group="failed"] .composer-queue-text').hover()
  await tip.waitFor()
  assert.equal(await tip.textContent(), 'prompt f\nno')
  await page.locator('[data-group="runnable"] .composer-queue-text').hover()
  await tip.filter({ hasText: 'prompt a' }).waitFor()
  assert.equal(await tip.textContent(), 'prompt a')
})

test('editing a failed row returns its text and files and saves the half-typed prompt', async (t) => {
  const page = await open(t, [])
  const removed = []
  page.on('request', (request) => request.method() === 'DELETE' && removed.push(request.url()))
  const ids = await upload(page, ['plan.txt'])
  await setQueue(page, [row('a'), { ...failed('f'), attachments: ids }, paused('p')])
  await field(page).click()
  await page.keyboard.type('half typed')
  await page.locator('[data-group="failed"] .composer-queue-text').hover()
  await edit(page, 'f').click()
  await page.waitForFunction(() => document.querySelector('.composer-input').value === 'prompt f')
  assert.deepEqual(await chipNames(page), ['plan.txt'])
  assert.deepEqual(
    (await queueOf(page)).map(([prompt, group, files]) => [prompt, group, files.length]),
    [['prompt a', 'queued', 0], ['prompt p', 'paused', 0], ['half typed', 'paused', 0]],
  )
  assert.equal(await page.locator('.composer-queue-error').count(), 0, 'the error left with the row')
  assert.deepEqual(removed, [], 'the file moved, it was not deleted')
})

test('stop from the command menu keeps every waiting prompt and its files', async (t) => {
  const page = await open(t, [])
  const requests = []
  page.on('request', (request) => request.method() !== 'GET' && requests.push(`${request.method()} ${new URL(request.url()).pathname}`))
  await page.route(`**/api/sessions/${SESSION}/stop`, (route) =>
    route.fulfill({
      json: {
        state: { sessionId: SESSION, status: 'exited', requesting: false, revision: 3, updatedAt: 2, stderr: [] },
      },
    }),
  )
  const ids = await upload(page, ['plan.txt', 'notes.txt'])
  requests.length = 0
  await setQueue(page, [row('a', { attachments: [ids[0]] }), failed('f'), paused('p', { attachments: [ids[1]] })])
  await page.keyboard.press('Control+k')
  await page.locator('.palette-input').fill('stop current')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => !document.querySelector('.palette-input'))
  await page.waitForFunction(() => document.querySelector('.composer-queue-notice')?.textContent.startsWith("Claude's process ended"))
  assert.equal(
    await page.locator('.composer-queue-notice').textContent(),
    "Claude's process ended · 3 prompts wait until you retry or cancel the failed one",
  )
  assert.deepEqual(await rowsOn(page), ['prompt a', 'prompt f', 'prompt p'])
  assert.deepEqual(
    (await queueOf(page)).map(([prompt, group, files]) => [prompt, group, files.length]),
    [['prompt a', 'queued', 1], ['prompt f', 'failed', 0], ['prompt p', 'paused', 1]],
  )
  assert.deepEqual(requests, [`POST /api/sessions/${SESSION}/stop`], 'nothing was sent, nothing deleted')
})

test('stop all from the composer menu still deletes the prompts and their files', async (t) => {
  const page = await open(t, [])
  const removed = []
  page.on('request', (request) => request.method() === 'DELETE' && removed.push(new URL(request.url()).pathname))
  await page.route(`**/api/sessions/${SESSION}/interrupt`, (route) =>
    route.fulfill({
      json: {
        state: { sessionId: SESSION, status: 'active', requesting: false, revision: 3, updatedAt: 2, stderr: [] },
      },
    }),
  )
  const ids = await upload(page, ['plan.txt'])
  await setQueue(page, [row('a', { attachments: ids }), paused('p')])
  await page.clock.install()
  await page.getByRole('button', { name: /^Prompt options/ }).click()
  const deleted = page.waitForResponse((response) => response.request().method() === 'DELETE')
  const answered = page.waitForResponse((response) => response.url().endsWith(`/${SESSION}/interrupt`))
  await page.getByRole('menuitem', { name: /stop all/ }).click()
  await page.waitForFunction(() => !document.querySelector('.composer-queue-row'))
  assert.deepEqual(await queueOf(page), [])
  await deleted
  assert.deepEqual(removed, [`/api/sessions/attachments/${ids[0]}`], 'the file of the dropped prompt was deleted')
  // The stop is over (interrupt answered, every timer it started run on the page clock): still one delete.
  await answered
  await page.clock.runFor(1000)
  await frames(page)
  assert.deepEqual(removed, [`/api/sessions/attachments/${ids[0]}`], 'and only once')
})
