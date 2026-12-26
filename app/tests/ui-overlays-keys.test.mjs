import test from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { openStory, readout } from './ui-overlays-page.mjs'

// Escape order, hotkeys, the parent-attached tooltip and the overlay registry in
// the browser. The dispatch rules are unit-tested in src/hotkeys.test.mjs. The
// composer and the picker of the overlay-escape story are stand-ins on the real
// registry. The tooltip's hover delay (380ms) runs on a clock the test moves.

test('escape, hotkeys, tooltip and registry', async (t) => {
  const harness = await startUiHarness(t, 'storybook')
  t.after(() => harness.close())

  await t.test('escape: a hover-opened popover closes before a stand-in composer folds', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-escape')
    await page.getByLabel('stand-in composer').focus()
    await trigger('details').hover()
    await panel('details').waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await panel('details').count(), 0)
    assert.equal(await readout(page, 0), 'expanded')
    assert.equal(await trigger('taken').textContent(), 'nobody yet')
    assert.equal(
      await page.evaluate(() => document.activeElement.getAttribute('aria-label')),
      'stand-in composer',
    )
    await page.keyboard.press('Escape')
    assert.equal(await readout(page, 0), 'folded')
    assert.equal(await trigger('taken').textContent(), 'composer')
  })

  await t.test('escape: modal, palette, stand-in composer, stand-in picker, one press each', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-escape')
    await trigger('palette layer').click()
    await trigger('consent over palette').click()
    await panel('consent over palette').waitFor()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('[role="dialog"]').count(), 0)
    await page.getByLabel('stand-in composer').focus()
    await page.keyboard.down('Control')
    assert.equal(await readout(page, 1), 'held')
    await page.keyboard.press('Escape')
    assert.equal(await readout(page, 1), 'held', 'the composer is before the picker')
    await page.keyboard.press('Escape')
    assert.equal(await readout(page, 1), 'off')
    assert.equal(await trigger('taken').textContent(), 'modal, palette, composer, picker')
    await page.keyboard.up('Control')
  })

  await t.test('escape: a palette opened over a modal stays second in line', async (t) => {
    const { page, trigger, panel, focused } = await openStory(t, harness, 'overlay-modal')
    await trigger('settings layer').click()
    await page.getByLabel('settings layer field').focus()
    // Only code can do this: the modal covers the page and blocks the palette's
    // keys. Decision 8 is literal about the order, so this pins what happens.
    await trigger('palette layer').evaluate((element) => element.click())
    await panel('palette layer').waitFor()
    assert.equal(await focused(), 'settings layer field', 'the modal keeps the focus')
    await page.keyboard.press('Escape')
    assert.equal(await panel('settings layer').count(), 0)
    assert.equal(await panel('palette layer').count(), 1)
    await page.keyboard.press('Tab')
    assert.equal(await focused(), 'palette layer field')
    await page.keyboard.press('Escape')
    assert.equal(await panel('palette layer').count(), 0)
  })

  await t.test('hotkeys: a modal ends a stand-in hold, and so does window blur', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-escape')
    await page.keyboard.down('Control')
    assert.equal(await readout(page, 1), 'held')
    await trigger('palette layer').evaluate((element) => element.click())
    await panel('palette layer').waitFor()
    assert.equal(await readout(page, 1), 'off')
    await page.keyboard.up('Control')
    await page.keyboard.down('Control')
    assert.equal(await readout(page, 1), 'off', 'no hold starts behind a modal')
    await page.keyboard.up('Control')
    await page.keyboard.press('Escape')
    await page.keyboard.down('Control')
    assert.equal(await readout(page, 1), 'held')
    await page.evaluate(() => window.dispatchEvent(new Event('blur')))
    assert.equal(await readout(page, 1), 'off')
    await page.keyboard.up('Control')
  })

  await t.test('hotkeys: a raw window listener keeps Escape to itself', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-escape')
    await trigger('details').hover()
    await panel('details').waitFor()
    await page.evaluate(() => {
      window.addEventListener(
        'keydown',
        (event) => {
          event.preventDefault()
          event.stopPropagation()
        },
        { capture: true, once: true },
      )
    })
    await page.keyboard.press('Escape')
    assert.equal(await panel('details').count(), 1)
    await page.keyboard.press('Escape')
    assert.equal(await panel('details').count(), 0)
  })

  await t.test('tooltip: opens on the focusable parent and points at the child', async (t) => {
    const { page, trigger, listeners } = await openStory(t, harness, 'overlay-parent-hint')
    const before = await listeners()
    const bubble = page.locator('[role="tooltip"]')
    await trigger('one hint').evaluate((element) => {
      element.style.marginLeft = '400px'
    })
    await page.keyboard.press('Tab')
    await bubble.waitFor()
    const described = await trigger('one hint').getAttribute('aria-describedby')
    assert.equal(described, await bubble.getAttribute('id'))
    const [tip, child] = await Promise.all([
      bubble.boundingBox(),
      trigger('one hint').locator('span').boundingBox(),
    ])
    assert.ok(Math.abs(tip.x + tip.width / 2 - (child.x + child.width / 2)) <= 1)
    await page.keyboard.press('Escape')
    assert.equal(await bubble.count(), 0)
    assert.equal(await trigger('one hint').getAttribute('aria-describedby'), null)
    assert.deepEqual(await listeners(), before)

    await page.clock.install()
    const box = await trigger('one hint').boundingBox()
    await page.mouse.move(box.x + 2, box.y + 2)
    await page.clock.runFor(450)
    await bubble.waitFor()
    await page.mouse.down()
    assert.equal(await bubble.count(), 0, 'a press closes it')
    await page.mouse.up()
    await page.clock.runFor(450) // past the hover delay: a timer to reopen it has fired
    assert.equal(await bubble.count(), 0)
  })

  await t.test('tooltip: two on one parent, and one without a parent', async (t) => {
    const { page, trigger } = await openStory(t, harness, 'overlay-parent-hint')
    const bubble = page.locator('[role="tooltip"]')
    const button = trigger('two hints')
    await button.focus()
    assert.equal(await bubble.textContent(), 'Running')
    assert.match(await button.getAttribute('aria-describedby'), /^sb-two-hints-note tooltip-/)
    await trigger('title').hover()
    await page.waitForFunction(
      () => document.querySelector('[role="tooltip"]')?.textContent === 'The full title',
    )
    assert.equal(await bubble.count(), 1)
    await page.mouse.move(5, 500)
    await page.waitForFunction(() => !document.querySelector('[role="tooltip"]'))
    assert.equal(await button.getAttribute('aria-describedby'), 'sb-two-hints-note')

    await trigger('plain').hover()
    await bubble.waitFor()
    assert.equal(await bubble.textContent(), 'Hover only')
    assert.equal(await trigger('plain').getAttribute('aria-describedby'), await bubble.getAttribute('id'))
  })

  await t.test('registry: the questions the composer and the shell ask', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-popover')
    const ask = () =>
      page.evaluate(async () => {
        const registry = await import('/src/ui/overlay-registry.ts')
        const inside = document.querySelector('[data-demo-panel="details"] button')
        const container = document.querySelector('.sb-panel')
        const other = document.querySelector('[data-demo="menu a"]')
        return {
          open: registry.isOverlayOpen(),
          popover: registry.isOverlayOpen({ layer: 'popover' }),
          palette: registry.isOverlayOpen({ layer: 'palette' }),
          inside: registry.isInOverlay(inside),
          mine: registry.isInOverlay(inside, { openedFrom: container }),
          notMine: registry.isInOverlay(inside, { openedFrom: other }),
          trigger: registry.isInOverlay(other),
          nothing: registry.isInOverlay(null) || registry.isInOverlay(window),
          pointer: registry.isPointerInOverlay({ openedFrom: container }),
        }
      })
    const answers = ['open', 'popover', 'palette', 'inside', 'mine', 'notMine', 'trigger', 'nothing', 'pointer']
    const closed = Object.fromEntries(answers.map((name) => [name, false]))
    assert.deepEqual(await ask(), closed)
    await trigger('details').hover()
    await panel('details').waitFor()
    const open = { ...closed, open: true, popover: true, inside: true, mine: true }
    assert.deepEqual(await ask(), open)
    await panel('details').hover()
    assert.deepEqual(await ask(), { ...open, pointer: true })
    assert.equal(await panel('details').getAttribute('data-overlay'), 'popover')
  })

  await t.test('registry: data-overlay and the registry agree about a modal', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-modal')
    await trigger('palette layer').click()
    await panel('palette layer').waitFor()
    assert.deepEqual(
      await page.evaluate(async () => {
        const registry = await import('/src/ui/overlay-registry.ts')
        const scrim = document.querySelector('.modal-scrim')
        return {
          layer: scrim.dataset.overlay,
          scrim: registry.isInOverlay(scrim),
          dialog: registry.isInOverlay(scrim.querySelector('[role="dialog"]'), { layer: 'palette' }),
          palette: registry.isOverlayOpen({ layer: 'palette' }),
          modal: registry.isOverlayOpen({ layer: 'modal' }),
          page: registry.isInOverlay(document.querySelector('[data-demo="settings layer"]')),
        }
      }),
      { layer: 'palette', scrim: true, dialog: true, palette: true, modal: false, page: false },
    )
  })
})
