// useHoldPicker and usePeekablePane in the browser with real Ctrl and Alt keys.
// The rules are unit-tested in src/ui/hold-picker.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { frames } from './helpers/page-probes.mjs'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openStory } from './ui-overlays-page.mjs'

async function openPicker(t, harness) {
  const story = await openStory(t, harness, 'ui-hold-picker')
  const { page, trigger } = story
  return {
    ...story,
    press: async (keys) => {
      for (const key of keys) await page.keyboard.press(key)
    },
    pane: (name) => page.locator(`[data-demo-pane="${name}"]`),
    strip: (name) => page.locator(`[data-demo-pane="${name}"] .ui-picker-strip`),
    /** What is selected: [session, crew]. */
    selected: () => Promise.all(['session', 'crew'].map((name) => trigger(name).textContent())),
  }
}

/** Runs in the page: records every strip that shows from now on, by pane. */
function watchStrips() {
  window.shownStrips = []
  new MutationObserver(() => {
    for (const pane of document.querySelectorAll('[data-demo-pane]')) {
      if (pane.querySelector('.ui-picker-strip')) window.shownStrips.push(pane.dataset.demoPane)
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true })
}

/**
 * Windows reports AltGr as Ctrl+Alt with the AltGraph modifier. A real keyboard
 * in this browser cannot send that, so these events are made.
 */
const BOTH = { ctrlKey: true, altKey: true, modifierAltGraph: true }
const ALT_GR = {
  down: [
    ['keydown', 'Control', 'ControlLeft', { ctrlKey: true }],
    ['keydown', 'AltGraph', 'AltRight', BOTH],
    ['keydown', '²', 'Digit2', BOTH],
  ],
  up: [
    ['keyup', 'Control', 'ControlLeft', { altKey: true }],
    ['keyup', 'AltGraph', 'AltRight', {}],
  ],
}

/** Runs in the page: dispatches the made key events. */
function altGr(events) {
  for (const [type, key, code, flags] of events) {
    document.body.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, ...flags }))
  }
}

test('hold pickers', async (t) => {
  const harness = await startUiHarness(t, 'storybook')
  t.after(() => harness.close())

  await t.test('type 1 0 under each modifier, from a text field', async (t) => {
    const { page, press, strip, selected } = await openPicker(t, harness)
    await page.getByLabel('field').focus()
    for (const [modifier, name] of [['Control', 'session'], ['Alt', 'crew']]) {
      await page.keyboard.down(modifier)
      await strip(name).waitFor()
      assert.equal(await strip(name).locator('.ui-picker-text').textContent(), 'press 1–… then release')
      await press(['1', '0'])
      assert.equal(await strip(name).locator('.ui-picker-text').textContent(), `${name} 10`)
      assert.equal(await page.locator('.ui-picker-badge[data-exact="true"]').textContent(), '10')
      await page.keyboard.up(modifier)
      assert.equal(await page.locator('.ui-picker-strip, .ui-picker-badge').count(), 0)
    }
    assert.deepEqual(await selected(), ['10', '10'])
    assert.equal(await page.getByLabel('field').inputValue(), '')
  })

  await t.test('arrows, and the numpad arrows without NumLock', async (t) => {
    const { page, press, selected } = await openPicker(t, harness)
    for (const modifier of ['Control', 'Alt']) {
      await page.keyboard.down(modifier)
      // Playwright's Numpad2 reports ArrowDown: a numpad with NumLock off.
      await press(['ArrowDown', 'Numpad2', 'ArrowUp', 'Numpad2'])
      await page.keyboard.up(modifier)
    }
    assert.deepEqual(await selected(), ['3', '3'])
  })

  await t.test('hand-off in both directions', async (t) => {
    const { page, press, strip, selected } = await openPicker(t, harness)
    for (const [from, to, shown] of [['Control', 'Alt', 'crew'], ['Alt', 'Control', 'session']]) {
      await page.keyboard.down(from)
      await press(['5'])
      await page.keyboard.down(to)
      await strip(shown).waitFor()
      assert.equal(await page.locator('.ui-picker-strip').count(), 1, 'one strip at a time')
      await press(['6'])
      await page.keyboard.up(from)
      await page.keyboard.up(to)
      assert.deepEqual(await selected(), ['1', '1'], 'nothing typed in between counts')
    }
  })

  await t.test('a quick Ctrl+Alt and AltGr never show the other picker', async (t) => {
    const { page } = await openPicker(t, harness)
    await page.evaluate(watchStrips)
    const shown = () => page.evaluate(() => [...new Set(window.shownStrips)])
    // A strip is published on the next frame; two frames later it would show.
    await page.evaluate(altGr, ALT_GR.down)
    await frames(page)
    await page.evaluate(altGr, ALT_GR.up)
    await frames(page)
    assert.deepEqual(await shown(), [], 'AltGr')

    // An installed clock keeps running; pauseAt stops it, so no animation frame
    // fires until runFor: both keys go down within one frame.
    const time = Date.now()
    await page.clock.install({ time })
    await page.clock.pauseAt(time + 5000)
    await page.keyboard.down('Control')
    await page.keyboard.down('Alt')
    await page.clock.runFor(50)
    await page.keyboard.up('Control')
    await page.keyboard.up('Alt')
    await page.clock.runFor(50)
    assert.deepEqual(await shown(), ['crew'], 'a quick Ctrl+Alt shows only the picker pressed last')
  })

  await t.test('Escape, window blur and a modal end a hold', async (t) => {
    const { page, press, strip, trigger, panel, selected } = await openPicker(t, harness)
    const ends = {
      Escape: () => page.keyboard.press('Escape'),
      blur: () => page.evaluate(() => void window.dispatchEvent(new Event('blur'))),
      modal: () => trigger('a modal').evaluate((element) => element.click()),
      suppress: () => trigger('suppress').evaluate((element) => element.click()),
    }
    for (const modifier of ['Control', 'Alt']) {
      for (const [name, end] of Object.entries(ends)) {
        if (name === 'suppress' && modifier === 'Alt') continue
        await page.keyboard.down(modifier)
        await press(['2'])
        await strip(modifier === 'Alt' ? 'crew' : 'session').waitFor()
        await end()
        await frames(page)
        assert.equal(await page.locator('.ui-picker-strip').count(), 0, `${modifier} ${name}`)
        await page.keyboard.up(modifier)
        assert.deepEqual(await selected(), ['1', '1'], `${modifier} ${name}`)
        if (name === 'modal') {
          await panel('a modal').waitFor()
          await page.keyboard.down(modifier)
          await frames(page)
          assert.equal(await page.locator('.ui-picker-strip').count(), 0, 'no hold behind a modal')
          await page.keyboard.up(modifier)
          await page.keyboard.press('Escape')
          assert.equal(await panel('a modal').count(), 0)
        }
      }
    }
  })

  await t.test('rows keep their nodes and the page its layout during a peek', async (t) => {
    const { page, pane, trigger } = await openPicker(t, harness)
    const main = () => trigger('main').evaluate((element) => JSON.stringify(element.getBoundingClientRect()))
    const before = await main()
    const row = await pane('session').locator('button').first().elementHandle()
    assert.equal(await pane('crew').count(), 0)
    await page.keyboard.down('Alt')
    await pane('crew').waitFor()
    assert.equal(await trigger('toggle crew').textContent(), 'crew list peeking')
    assert.equal(await main(), before)
    await page.keyboard.up('Alt')
    assert.equal(await pane('crew').count(), 0)
    await page.keyboard.down('Control')
    await page.locator('.ui-picker-badge').first().waitFor()
    assert.equal(await row.evaluate((element) => element.isConnected), true)
    await page.keyboard.up('Control')
  })

  await t.test('toggling a peeking pane pins it; closing it during the hold closes it', async (t) => {
    const { page, pane, trigger } = await openPicker(t, harness)
    const toggle = () => trigger('toggle crew').evaluate((element) => element.click())
    await page.keyboard.down('Alt')
    await pane('crew').waitFor()
    await toggle()
    assert.equal(await trigger('toggle crew').textContent(), 'crew list open')
    await toggle()
    assert.equal(await pane('crew').count(), 0, 'closed, although Alt is still down')
    await page.keyboard.up('Alt')
    await page.keyboard.down('Alt')
    await pane('crew').waitFor()
    await page.keyboard.up('Alt')
    assert.equal(await pane('crew').count(), 0)
  })

  await t.test('a peek is never stored', async (t) => {
    const { page } = await openPicker(t, harness)
    await page.evaluate(async () => {
      const { mountPane } = await import('/tests/ui-picker-pane.mjs')
      window.demo = mountPane()
    })
    const step = (name, ...args) =>
      page.evaluate(async ([method, values]) => {
        window.demo[method]?.(...values)
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
        return { shown: window.demo.read(), writes: window.demo.writes }
      }, [name, args])
    const mounted = [['skein.layout.demoPane', 'false']]
    assert.deepEqual(await step(''), { shown: 'closed', writes: mounted })
    assert.deepEqual(await step('peek', true), { shown: 'peeking', writes: mounted })
    assert.deepEqual(await step('peek', false), { shown: 'closed', writes: mounted })
    await step('peek', true)
    const pinned = [...mounted, ['skein.layout.demoPane', 'true']]
    assert.deepEqual(await step('toggle'), { shown: 'open', writes: pinned })
    assert.deepEqual(await step('peek', false), { shown: 'open', writes: pinned })
    // Kept closed on mount: the stored preference stays open until the user acts.
    assert.deepEqual(await step('remount', { startClosed: true }), {
      shown: 'closed',
      writes: [...pinned, ['skein.layout.demoPane', 'true']],
    })
    assert.equal((await step('toggle')).shown, 'open')
  })

  await t.test('no window or document listener is left after unmount', async (t) => {
    const { page, trigger, listeners } = await openPicker(t, harness)
    const toggle = () => trigger('mount').evaluate((element) => element.click())
    await toggle()
    const start = await listeners()
    for (let round = 0; round < 3; round += 1) {
      await toggle()
      assert.notDeepEqual(await listeners(), start)
      await page.keyboard.down('Alt')
      await page.keyboard.press('2')
      await toggle()
      await page.keyboard.up('Alt')
      assert.deepEqual(await listeners(), start)
    }
    t.diagnostic(`listeners without the pickers: ${JSON.stringify(start)}`)
  })
})
