import test from 'node:test'
import assert from 'node:assert/strict'
import { SESSION, card, field, mountHost, waitForState } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { frames } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

// What the composer does with the keyboard and with presses outside the card:
// Ctrl+Space dictation (start, repeat, release, blur, Escape) and the fold on an
// outside press. The microphone and the speech worker are never reached: the
// bridge is a recorder and getUserMedia never answers.

const ui = useFixtureBrowser()

/** A recording bridge over the fixture one, and probes on the window. */
function installProbes() {
  return import('/src/fixture-kit/stt-bridge.ts').then(({ createSttBridge, STT_STATUS }) => {
    const calls = []
    const seen = []
    const bridge = createSttBridge(STT_STATUS.ready)
    bridge.start = (sessionId) => {
      calls.push('start')
      return Promise.resolve({ ok: true, sessionId })
    }
    bridge.stop = () => calls.push('stop')
    bridge.cancel = () => calls.push('cancel')
    window.skeinStt = bridge
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      configurable: true,
      value: () => new Promise(() => {}),
    })
    for (const type of ['keydown', 'keyup']) {
      window.addEventListener(type, (event) => {
        const mark = event.key === 'Control' ? 'Control' : event.code
        seen.push(`${type}:${mark}${event.repeat ? ':repeat' : ''}`)
      })
    }
    window.probe = { calls, seen }
  })
}

const probe = (page) => page.evaluate(() => ({ calls: [...window.probe.calls], seen: [...window.probe.seen] }))
const clear = (page) =>
  page.evaluate(() => {
    window.probe.calls.length = 0
    window.probe.seen.length = 0
  })
const state = (page) => card(page).getAttribute('data-composer-state')

/** The production composer alone on the session page, open; nothing in it has the focus. */
async function openHost(t) {
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${SESSION}`)
  await card(page).waitFor()
  await mountHost(page, { defaultExpanded: true })
  return page
}

/** The same with the recording bridge, and the focus in the prompt. */
async function openComposer(t) {
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${SESSION}`)
  await card(page).waitFor()
  await page.evaluate(installProbes)
  await mountHost(page, { defaultExpanded: true })
  await page.locator('.mic-button').waitFor()
  await field(page).click()
  await page.waitForFunction(() => document.activeElement?.className === 'composer-input')
  await clear(page)
  return page
}

/** Hold Control and Space until the bridge was asked to start. */
async function holdToTalk(page) {
  await page.keyboard.down('Control')
  await page.keyboard.down('Space')
  await page.waitForFunction(() => window.probe.calls.includes('start'))
}

test('Ctrl+Space starts once; a repeat is not taken; Space up stops and is swallowed', async (t) => {
  const page = await openComposer(t)
  await field(page).fill('before')
  await holdToTalk(page)
  assert.equal(await field(page).inputValue(), 'before', 'the space is not typed')
  await page.keyboard.down('Space')
  assert.deepEqual((await probe(page)).calls, ['start'], 'a repeat starts nothing')
  // The first press never reaches the window's bubbling listeners; the repeat does.
  assert.deepEqual((await probe(page)).seen, ['keydown:Control', 'keydown:Space:repeat'])
  await clear(page)
  await page.keyboard.up('Space')
  assert.deepEqual((await probe(page)).calls, ['stop'])
  assert.deepEqual((await probe(page)).seen, [], 'Space up is swallowed')
  await page.keyboard.up('Control')
  assert.deepEqual((await probe(page)).seen, ['keyup:Control'], 'Control up reaches the page')
  assert.deepEqual((await probe(page)).calls, ['stop'], 'one stop only')
})

test('releasing Control stops; Control up reaches the page', async (t) => {
  const page = await openComposer(t)
  await holdToTalk(page)
  await clear(page)
  await page.keyboard.up('Control')
  assert.deepEqual((await probe(page)).calls, ['stop'])
  assert.deepEqual((await probe(page)).seen, ['keyup:Control'])
  await page.keyboard.up('Space')
})

test('no start with the focus outside the composer, or with another modifier', async (t) => {
  const page = await openComposer(t)
  await page.locator('#before').focus()
  await page.keyboard.press('Control+Space')
  await page.locator('#after').focus()
  await page.keyboard.press('Control+Space')
  await field(page).focus()
  await page.keyboard.press('Control+Shift+Space')
  await page.keyboard.press('Control+Alt+Space')
  await page.keyboard.press('Space')
  assert.deepEqual((await probe(page)).calls, [])
})

test('window blur stops a running dictation, and only then', async (t) => {
  const page = await openComposer(t)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.deepEqual((await probe(page)).calls, [], 'idle: nothing to stop')
  await holdToTalk(page)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  assert.deepEqual((await probe(page)).calls, ['start', 'stop'])
  await clear(page)
  // The hold is forgotten: a later key-up has nothing to stop.
  await page.keyboard.up('Space')
  await page.keyboard.up('Control')
  assert.deepEqual((await probe(page)).calls, [])
})

test('Escape cancels a running dictation and nothing else; idle it folds', async (t) => {
  const page = await openComposer(t)
  await field(page).fill('keep me')
  await holdToTalk(page)
  await page.keyboard.up('Space')
  await page.keyboard.up('Control')
  await page.waitForFunction(() => window.probe.calls.includes('stop'))
  await clear(page)
  // After the release the dictation is finalizing: Escape still cancels it.
  await page.keyboard.press('Escape')
  const afterEscape = await probe(page)
  assert.deepEqual(afterEscape.calls, ['cancel'])
  assert.deepEqual(afterEscape.seen, ['keyup:Escape'], 'no window listener saw the Escape key-down')
  // A fold comes in the key's own task or in a zero timer: both before two frames.
  await frames(page)
  assert.equal(await state(page), 'expanded', 'the composer did not fold')
  assert.equal(await field(page).inputValue(), 'keep me')
  await page.keyboard.press('Escape')
  await waitForState(page, 'compact')
  assert.deepEqual((await probe(page)).calls, ['cancel'], 'idle Escape is not taken')
})

test('Escape in the listening phase cancels and the card stays open', async (t) => {
  const page = await openComposer(t)
  await holdToTalk(page)
  await clear(page)
  await page.keyboard.press('Escape')
  assert.deepEqual((await probe(page)).calls, ['cancel'])
  assert.deepEqual((await probe(page)).seen, ['keyup:Escape'])
  await page.keyboard.up('Space')
  await page.keyboard.up('Control')
  // A fold comes in the key's own task or in a zero timer: both before two frames.
  await frames(page)
  assert.equal(await state(page), 'expanded')
  assert.deepEqual((await probe(page)).calls, ['cancel'], 'the hold is not stopped twice')
})

// Decision 8 gives Escape to one layer per press: popover, modal, palette,
// composer. Dictation sits in the composer layer, so an open overlay takes the
// key first. The old window-capture listener took it before every layer, so
// these two tests describe the new order and would fail on the old code.
test('Escape with the context popover open: the popover closes, dictation goes on', async (t) => {
  const page = await openComposer(t)
  await holdToTalk(page)
  await page.locator('.composer-context .context-status').hover()
  await page.locator('.context-pop').waitFor()
  await clear(page)
  await page.keyboard.press('Escape')
  await page.locator('.context-pop').waitFor({ state: 'detached' })
  assert.deepEqual((await probe(page)).calls, [], 'dictation was not cancelled')
  await page.keyboard.press('Escape')
  assert.deepEqual((await probe(page)).calls, ['cancel'], 'the second press cancels it')
  assert.equal(await state(page), 'expanded', 'the card stays open')
  await page.keyboard.up('Space')
  await page.keyboard.up('Control')
  assert.deepEqual((await probe(page)).calls, ['cancel'])
})

test('Escape with a modal open: the modal closes, dictation goes on, the release stops it', async (t) => {
  const page = await openComposer(t)
  await holdToTalk(page)
  await page.evaluate(async () => {
    const { mountModal } = await import('/tests/composer-host.mjs')
    mountModal()
  })
  await page.locator('[role="dialog"]').waitFor()
  await clear(page)
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.modalHost.dismissed === 1)
  assert.deepEqual((await probe(page)).calls, [], 'dictation was not cancelled')
  await page.evaluate(() => window.modalHost.close())
  await page.locator('[role="dialog"]').waitFor({ state: 'detached' })
  await page.keyboard.up('Space')
  await page.keyboard.up('Control')
  assert.deepEqual((await probe(page)).calls, ['stop'], 'the release stops it once')
})

test('an outside press folds the card; a press in the card or its popover does not', async (t) => {
  const page = await openHost(t)
  // Nothing in the open card has the focus, so no blur can fold it: only the press outside.
  assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY')
  await page.mouse.click(2, 2)
  await waitForState(page, 'compact')

  await page.locator('.composer-mini').click()
  await waitForState(page, 'expanded')
  await field(page).click()
  // A fold comes in the press's own task or in a zero timer: both before two frames.
  await frames(page)
  assert.equal(await state(page), 'expanded')
  await page.locator('.composer-context .context-status').hover()
  const pop = page.locator('.context-pop')
  await pop.waitFor()
  const box = await pop.boundingBox()
  await page.mouse.click(box.x + 3, box.y + 3)
  await frames(page)
  assert.equal(await state(page), 'expanded', 'a press in its popover is not outside')
})
