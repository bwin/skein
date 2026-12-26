import test from 'node:test'
import assert from 'node:assert/strict'
import { startUiHarness } from './helpers/ui-harness.mjs'
import { moveTo, openStory, readout } from './ui-overlays-page.mjs'

// Popover and Modal on their own story pages. Placement arithmetic and roving
// keys are unit-tested in src/ui/. The production menus, palette and consent
// sheet are in overlays.test.mjs; where both files check a rule, this one adds
// what the production overlays do not have: flipping, the hover popover, a
// press inside, a focus trap entered from nowhere, the dismiss reasons, a menu
// and a modal inside a modal.

test('popover and modal', async (t) => {
  const harness = await startUiHarness(t, 'storybook')
  t.after(() => harness.close())

  await t.test('popover: flips and keeps 8px to all four edges', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-popover')
    const open = async (name, left, top) => {
      await moveTo(trigger(name), left, top)
      await trigger(name).click()
      await panel(name).waitFor()
      const box = await panel(name).boundingBox()
      const side = await panel(name).getAttribute('data-side')
      await page.keyboard.press('Escape')
      await panel(name).waitFor({ state: 'detached' })
      return { ...box, side }
    }
    const middle = await open('menu a', 500, 200)
    assert.deepEqual([middle.x, middle.y, middle.width, middle.side], [340, 224, 220, 'below'])

    const low = await open('menu a', 500, 560)
    assert.equal(low.side, 'above')
    assert.equal(low.y + low.height, 560)

    assert.equal((await open('menu a', 0, 200)).x, 8)
    const right = await open('details', 940, 300)
    assert.equal(right.x + right.width, 992)
    const top = await open('details', 500, 4)
    assert.deepEqual([top.side, top.y], ['below', 36])

    await page.setViewportSize({ width: 1000, height: 160 })
    const squeezed = await open('menu a', 500, 60)
    assert.ok(squeezed.y >= 8 && squeezed.y + squeezed.height <= 152, JSON.stringify(squeezed))
  })

  await t.test('popover: closes when its trigger scrolls out of view', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-popover')
    await trigger('menu a').click()
    await panel('menu a').waitFor()
    await moveTo(trigger('menu a'), 100, -60)
    await page.evaluate(() => window.dispatchEvent(new Event('scroll')))
    await panel('menu a').waitFor({ state: 'detached' })
  })

  await t.test('popover: one open at a time, and a hover does not replace a pinned one', async (t) => {
    const { page, trigger, panel, focused } = await openStory(t, harness, 'overlay-popover')
    const openCount = () => page.locator('[data-overlay="popover"]').count()

    await trigger('menu a').focus()
    await page.keyboard.press('Enter')
    await panel('menu a').waitFor()
    // Opened without any press, so only the registry can close the first one.
    await trigger('menu b').evaluate((element) => element.click())
    await panel('menu b').waitFor()
    assert.equal(await openCount(), 1)
    assert.equal(await focused(), 'one')

    await trigger('details').hover()
    // A key in the menu comes after the hover: by then a replacement would show.
    await page.keyboard.press('ArrowDown')
    assert.equal(await focused(), 'three')
    assert.equal(await panel('menu b').count(), 1, 'the pinned menu stays')
    assert.equal(await openCount(), 1)

    await page.keyboard.press('Escape')
    await page.mouse.move(5, 500)
    await trigger('details').hover()
    await panel('details').waitFor()
    await trigger('menu a').evaluate((element) => element.click())
    await panel('menu a').waitFor()
    assert.equal(await openCount(), 1, 'a press replaces a hovered popover')
  })

  // Tab, Escape and a choice returning focus to the same trigger element are
  // checked on the production split-button menu in overlays.test.mjs.
  await t.test('popover: roving keys skip the disabled row, wrap, and jump with Home and End', async (t) => {
    const { page, trigger, focused } = await openStory(t, harness, 'overlay-popover')
    await trigger('menu a').focus()
    await page.keyboard.press('Enter')
    assert.equal(await focused(), 'one')
    await page.keyboard.press('ArrowDown')
    assert.equal(await focused(), 'three', 'the disabled row is skipped')
    await page.keyboard.press('ArrowDown')
    assert.equal(await focused(), 'one', 'wraps')
    await page.keyboard.press('ArrowUp')
    assert.equal(await focused(), 'three')
    await page.keyboard.press('Home')
    assert.equal(await focused(), 'one')
    await page.keyboard.press('End')
    assert.equal(await focused(), 'three')
  })

  await t.test('popover: an outside press closes it and leaves focus where the press put it', async (t) => {
    const { page, trigger, panel, focused } = await openStory(t, harness, 'overlay-popover')
    await trigger('menu a').click()
    await panel('menu a').waitFor()
    await panel('menu a').click({ position: { x: 3, y: 3 } })
    assert.equal(await panel('menu a').count(), 1, 'a press inside keeps it open')

    await page.getByLabel('field').click()
    assert.equal(await panel('menu a').count(), 0)
    assert.equal(await focused(), 'field')

    await trigger('menu a').click()
    await page.mouse.click(500, 560)
    await page.waitForFunction(() => document.activeElement?.dataset.demo === 'menu a')

    await trigger('menu a').click()
    await trigger('menu a').click()
    assert.equal(await panel('menu a').count(), 0, 'a press on the trigger toggles once')
  })

  await t.test('popover: hover and focus open it without moving focus', async (t) => {
    const { page, trigger, panel, focused } = await openStory(t, harness, 'overlay-popover')
    // The page's timers run on a clock the test moves: the close delay (180ms)
    // has passed for certain once the clock has run past it.
    await page.clock.install()
    await page.getByLabel('field').focus()
    await trigger('details').hover()
    await panel('details').waitFor()
    assert.equal(await focused(), 'field')
    await panel('details').hover()
    await page.clock.runFor(260)
    assert.equal(await panel('details').count(), 1, 'survives the way into the panel')
    await page.mouse.move(5, 500)
    await page.clock.runFor(260)
    await panel('details').waitFor({ state: 'detached' })
    assert.equal(await focused(), 'field')

    await page.keyboard.press('Shift+Tab')
    await panel('details').waitFor()
    assert.equal(await panel('details').getAttribute('data-opened-by'), 'focus')
    assert.equal(await focused(), 'details')
    await page.keyboard.press('Enter')
    assert.equal(await panel('details').getAttribute('data-opened-by'), 'press')
    assert.equal(await focused(), 'details', 'the panel has focus now')
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('role')), 'dialog')
    await page.keyboard.press('Tab')
    assert.equal(await focused(), 'action')
    await page.keyboard.press('Tab')
    assert.equal(await panel('details').count(), 0)
    assert.equal(await focused(), 'details')
    await page.clock.runFor(260)
    assert.equal(await panel('details').count(), 0, 'returned focus does not reopen it')
  })

  await t.test('modal: initial focus, trap, Escape, focus back to the opener', async (t) => {
    const { page, trigger, panel, listeners, focused } = await openStory(t, harness, 'overlay-modal')
    const before = await listeners()
    await trigger('settings layer').focus()
    await page.keyboard.press('Enter')
    await panel('settings layer').waitFor()
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('role')), 'dialog')

    await page.keyboard.press('Shift+Tab')
    assert.equal(await focused(), 'close', 'from the dialog back to its last control')
    await page.keyboard.press('Tab')
    assert.equal(await focused(), 'settings layer field')
    for (let i = 0; i < 9; i += 1) {
      await page.keyboard.press('Tab')
      assert.equal(
        await page.evaluate(() => document.querySelector('[role="dialog"]').contains(document.activeElement)),
        true,
      )
    }
    await page.evaluate(() => document.querySelector('[data-demo="palette layer"]').focus())
    await page.waitForFunction(() =>
      document.querySelector('[role="dialog"]').contains(document.activeElement),
    )
    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press('Tab')
    assert.equal(await focused(), 'settings layer field', 'Tab from nowhere enters the dialog')

    await page.evaluate(() => document.activeElement.blur())
    await page.keyboard.press('Escape')
    assert.equal(await panel('settings layer').count(), 0)
    assert.equal(await focused(), 'settings layer')
    assert.deepEqual(await listeners(), before)
  })

  await t.test('modal: scrim press, and dismissOnScrim={false}', async (t) => {
    const { page, trigger, panel, focused } = await openStory(t, harness, 'overlay-modal')
    await trigger('settings layer').click()
    await panel('settings layer').waitFor()
    await page.getByLabel('settings layer field').click()
    assert.equal(await panel('settings layer').count(), 1)
    await page.mouse.click(4, 4)
    assert.equal(await panel('settings layer').count(), 0)
    assert.equal(await readout(page, 0), 'scrim')
    assert.equal(await focused(), 'settings layer')

    await trigger('consent layer').click()
    await page.getByLabel('consent layer field').focus()
    await page.mouse.click(4, 4)
    assert.equal(await panel('consent layer').count(), 1)
    assert.equal(await focused(), 'consent layer field', 'focus does not drop to the body')
    await page.keyboard.press('Escape')
    assert.equal(await panel('consent layer').count(), 0)
    assert.equal(await readout(page, 0), 'escape')
  })

  await t.test('modal: layers come from the z tokens', async (t) => {
    const { page, trigger, panel } = await openStory(t, harness, 'overlay-modal')
    const token = (name) =>
      page.evaluate((property) => getComputedStyle(document.documentElement).getPropertyValue(property).trim(), name)
    const layers = [['settings layer', '--z-settings'], ['palette layer', '--z-palette'], ['consent layer', '--z-consent']]
    const tokens = await Promise.all(layers.map(([, name]) => token(name)))
    const [settings, palette, consent] = tokens.map(Number)
    assert.ok(settings < palette && palette < consent, `settings < palette < consent: ${tokens}`)
    for (const [index, [name]] of layers.entries()) {
      await trigger(name).click()
      await panel(name).waitFor()
      assert.equal(
        await page.locator('.modal-scrim').evaluate((element) => getComputedStyle(element).zIndex),
        tokens[index],
        name,
      )
      await page.keyboard.press('Escape')
    }
  })

  await t.test('modal: a menu inside and a modal on top each take one Escape', async (t) => {
    const { page, trigger, panel, focused } = await openStory(t, harness, 'overlay-modal')
    await trigger('settings layer').click()
    await trigger('menu in modal').click()
    await panel('menu in modal').waitFor()
    assert.equal(await focused(), 'one', 'the trap lets focus into the portalled menu')
    await page.keyboard.press('ArrowDown')
    assert.equal(await focused(), 'three')
    await page.keyboard.press('Escape')
    assert.equal(await panel('menu in modal').count(), 0)
    assert.equal(await panel('settings layer').count(), 1)
    assert.equal(await focused(), 'menu in modal')

    // Opening a modal closes an open menu.
    await page.keyboard.press('Enter')
    await panel('menu in modal').waitFor()
    await trigger('stacked consent').evaluate((element) => element.click())
    await panel('stacked consent').waitFor()
    assert.equal(await panel('menu in modal').count(), 0)
    await page.keyboard.press('Tab')
    assert.equal(await focused(), 'stacked consent field', 'the upper modal has the trap')
    await page.keyboard.press('Escape')
    assert.equal(await panel('stacked consent').count(), 0)
    assert.equal(await panel('settings layer').count(), 1)
    assert.equal(await focused(), 'menu in modal', 'back to the trigger of the menu it closed')
    await page.keyboard.press('Escape')
    assert.equal(await panel('settings layer').count(), 0)
  })

  await t.test('modal: a specimen in an inert preview takes no focus and no keys', async (t) => {
    const { page, focused } = await openStory(t, harness, 'overlay-modal')
    await page.goto(`${harness.baseUrl}?storybook=1#/controls`)
    const opener = page.locator('.sb-preview [data-demo="settings layer"]')
    await opener.waitFor({ state: 'attached' })
    await opener.evaluate((element) => element.click())
    const panel = page.locator('[data-demo-panel="settings layer"]')
    await panel.waitFor({ state: 'attached' })
    assert.equal(await focused(), 'body')
    await page.keyboard.press('Escape')
    assert.equal(await panel.count(), 1)
    await page.keyboard.press('Tab')
    assert.notEqual(await focused(), 'body', 'Tab still moves through the storybook')
  })
})
