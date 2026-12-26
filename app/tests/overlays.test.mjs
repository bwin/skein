import test from 'node:test'
import assert from 'node:assert/strict'
import { openStory } from './helpers/gallery.mjs'
import { countListeners, liveListeners, settle } from './helpers/page-probes.mjs'
import { startUiHarness } from './helpers/ui-harness.mjs'

// The menus, the command palette and the MCP consent sheet on the real
// components, each on its own story page. The primitives themselves are tested
// in ui-overlays*.test.mjs and src/ui/.

async function openEmbed(t, harness, story, { variant, ready }) {
  const page = await openStory(t, harness.browser, harness.baseUrl, story, { variant, width: 1000, height: 600 })
  // Count the listeners from the app's first script on.
  await page.addInitScript(countListeners)
  await page.reload()
  await page.waitForSelector(ready)
  return {
    page,
    listeners: () => liveListeners(page),
    /** What has focus, by accessible name, or `body`. */
    focused: () =>
      page.evaluate(() => {
        const active = document.activeElement
        if (!active || active === document.body) return 'body'
        return active.getAttribute('aria-label') ?? active.textContent.trim().slice(0, 40)
      }),
    popovers: () => page.locator('[data-overlay="popover"]').count(),
  }
}

test('overlays on the primitives', async (t) => {
  const harness = await startUiHarness(t, 'storybook')
  t.after(() => harness.close())

  await t.test('menus: opening one from the keyboard closes the other', async (t) => {
    const { page, focused, popovers } = await openEmbed(t, harness, 'controls/split-button', {
      variant: 'two-menus',
      ready: '[aria-label="Second options"]',
    })
    const first = page.getByRole('button', { name: 'Prompt options: queue or stop' })
    const second = page.getByRole('button', { name: 'Second options' })
    const agent = page.getByRole('button', { name: /^Subagent selector/ })

    await first.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('menu', { name: 'Prompt options: queue or stop' }).waitFor()
    assert.match(await focused(), /^queue prompt/, 'the first row has focus')
    assert.equal(await popovers(), 1)

    await second.focus()
    await page.keyboard.press('ArrowDown')
    await page.getByRole('menu', { name: 'Second options' }).waitFor()
    assert.equal(await page.getByRole('menu', { name: 'Prompt options: queue or stop' }).count(), 0)
    assert.equal(await popovers(), 1)

    await agent.focus()
    await page.keyboard.press('ArrowUp')
    await page.getByRole('dialog', { name: 'Subagents' }).waitFor()
    assert.equal(await page.getByRole('menu', { name: 'Second options' }).count(), 0)
    assert.equal(await popovers(), 1)
    assert.match(await focused(), /.+/)
    assert.equal(
      await page.evaluate(() => document.activeElement.getAttribute('role')),
      'option',
      'ArrowUp opens on the last option',
    )

    await first.focus()
    await page.keyboard.press('Space')
    await page.getByRole('menu', { name: 'Prompt options: queue or stop' }).waitFor()
    assert.equal(await page.getByRole('dialog', { name: 'Subagents' }).count(), 0)
    assert.equal(await popovers(), 1)
  })

  await t.test('menus: Escape, Tab and a choice return focus to the trigger', async (t) => {
    const { page, focused } = await openEmbed(t, harness, 'controls/split-button', {
      variant: 'two-menus',
      ready: '[aria-label="Second options"]',
    })
    const chevron = page.getByRole('button', { name: 'Prompt options: queue or stop' })
    const trigger = page.getByRole('button', { name: /^Subagent selector/ })
    const menu = page.getByRole('menu', { name: 'Prompt options: queue or stop' })
    const panel = page.getByRole('dialog', { name: 'Subagents' })
    const node = await chevron.elementHandle()

    await chevron.focus()
    await page.keyboard.press('Enter')
    await menu.waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await menu.count(), 0)
    assert.equal(await focused(), 'Prompt options: queue or stop')

    await page.keyboard.press('Enter')
    await menu.waitFor()
    await page.keyboard.press('Tab')
    assert.equal(await menu.count(), 0)
    assert.equal(await focused(), 'Prompt options: queue or stop')

    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.equal(await menu.count(), 0)
    assert.equal(await focused(), 'Prompt options: queue or stop')
    assert.match(await page.locator('.sb-readout').first().textContent(), /new session/)
    assert.equal(
      await node.evaluate((element) => element === document.querySelector('.split-button-chev')),
      true,
      'the trigger is the same element throughout',
    )

    // The chevron turns once, from the primitive's own state.
    await chevron.click()
    await menu.waitFor()
    assert.equal(
      await page.evaluate(async () => {
        const mark = document.querySelector('.split-button-chev .ui-chevron')
        await Promise.all(mark.getAnimations().map((animation) => animation.finished))
        return getComputedStyle(mark).transform
      }),
      'matrix(-1, 0, 0, -1, 0, 0)',
    )
    await chevron.click()
    assert.equal(await menu.count(), 0)

    await trigger.focus()
    await page.keyboard.press('Enter')
    await panel.waitFor()
    assert.match(await focused(), /^main/, 'the selected option takes focus')
    await page.keyboard.press('Escape')
    assert.equal(await panel.count(), 0)
    assert.match(await focused(), /^Subagent selector/)

    await page.keyboard.press('Enter')
    await panel.waitFor()
    await page.keyboard.press('Tab')
    assert.equal(await panel.count(), 0)
    assert.match(await focused(), /^Subagent selector/)

    await page.keyboard.press('Enter')
    await panel.waitFor()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    assert.equal(await panel.count(), 0)
    await page.waitForFunction(() =>
      document.activeElement?.classList.contains('header-agent-trigger'),
    )
  })

  await t.test('menus: a press outside closes, a press on the main action does not', async (t) => {
    const { page, popovers } = await openEmbed(t, harness, 'controls/split-button', {
      variant: 'two-menus',
      ready: '[aria-label="Second options"]',
    })
    const chevron = page.getByRole('button', { name: 'Prompt options: queue or stop' })
    await chevron.click()
    await page.getByRole('menu').waitFor()
    await page.getByRole('button', { name: 'Send prompt' }).click()
    assert.equal(await popovers(), 0, 'the main action runs and closes the menu')
    assert.match(await page.locator('.sb-readout').first().textContent(), /main send/)

    await chevron.click()
    await page.getByRole('menu').waitFor()
    await page.mouse.click(900, 500)
    assert.equal(await popovers(), 0)
  })

  await t.test('menus: placement keeps 8px to the edges and follows a resize', async (t) => {
    const { page } = await openEmbed(t, harness, 'controls/split-button', {
      variant: 'two-menus',
      ready: '[aria-label="Second options"]',
    })
    const trigger = page.getByRole('button', { name: /^Subagent selector/ })
    await trigger.click()
    const panel = page.getByRole('dialog', { name: 'Subagents' })
    await panel.waitFor()
    const inside = (element) => {
      const box = element.getBoundingClientRect()
      return box.x >= 8 && box.y >= 8 && box.right <= innerWidth - 8 && box.bottom <= innerHeight - 8
    }
    assert.equal(await panel.evaluate(inside), true)
    await page.setViewportSize({ width: 330, height: 260 })
    // The panel is placed again after the resize: settled, it is inside.
    assert.equal(await settle(page, inside, await panel.elementHandle()), true, 'after the viewport shrank')
  })

  await t.test('menus: a trigger that unmounts while its menu is open leaves nothing behind', async (t) => {
    const { page, listeners, popovers, focused } = await openEmbed(t, harness, 'controls/split-button', {
      variant: 'two-menus',
      ready: '[aria-label="Second options"]',
    })
    const before = await listeners()
    const trigger = page.getByRole('button', { name: /^Subagent selector/ })
    await trigger.focus()
    await page.keyboard.press('Enter')
    await page.getByRole('dialog', { name: 'Subagents' }).waitFor()
    assert.notDeepEqual(await listeners(), before)
    // No press: only the registry could have closed it.
    await page.getByRole('button', { name: 'remove agent selector' }).evaluate((element) => element.click())
    assert.equal(await trigger.count(), 0)
    assert.equal(await popovers(), 0)
    assert.deepEqual(await listeners(), before)
    await page.keyboard.press('Tab')
    assert.equal(await focused(), 'remove agent selector', 'Tab goes on from where the trigger was')
    await page.getByRole('button', { name: 'Prompt options: queue or stop' }).click()
    await page.getByRole('menu', { name: 'Prompt options: queue or stop' }).waitFor() // another one opens
  })

  await t.test('palette: Escape and Ctrl+K close it, focus returns, Tab stays on the input', async (t) => {
    const { page, focused, listeners } = await openEmbed(t, harness, 'views/command-palette', {
      ready: '.palette-input',
    })
    const input = page.locator('.palette-input')
    const dialog = page.getByRole('dialog', { name: 'Command palette' })
    await page.waitForFunction(() => document.activeElement?.classList.contains('palette-input'))
    assert.equal(await dialog.getAttribute('aria-modal'), 'true')
    assert.equal(await page.locator('.palette-backdrop').getAttribute('data-overlay'), 'palette')

    await page.keyboard.press('Tab')
    assert.equal(await focused(), 'Search commands and sessions')
    await page.keyboard.press('Shift+Tab')
    assert.equal(await focused(), 'Search commands and sessions')

    await page.keyboard.press('Escape')
    assert.equal(await input.count(), 0)

    const trigger = page.getByRole('button', { name: 'open palette · ctrl k' })
    await trigger.focus()
    const before = await listeners()
    await page.keyboard.press('Control+K')
    await input.waitFor()
    await page.keyboard.press('Control+K')
    assert.equal(await input.count(), 0, 'the palette key closes it again')
    assert.equal(await focused(), 'open palette · ctrl k')
    assert.deepEqual(await listeners(), before, 'nothing is left registered')

    await page.keyboard.press('Control+K')
    await input.waitFor()
    await page.keyboard.type('@sess')
    await page.keyboard.press('Escape')
    assert.equal(await input.count(), 0)
    assert.equal(await focused(), 'open palette · ctrl k')

    // A press on the backdrop closes it; a press inside does not.
    await page.keyboard.press('Control+K')
    await input.waitFor()
    await page.locator('.palette-foot').click()
    assert.equal(await input.count(), 1)
    await page.mouse.click(5, 5)
    assert.equal(await input.count(), 0)
    assert.equal(await focused(), 'open palette · ctrl k', 'focus goes back to the opener')
  })

  await t.test('consent: a press on the scrim does not dismiss it; the tab order is kept', async (t) => {
    const { page, focused } = await openEmbed(t, harness, 'views/mcp-consent', {
      ready: '.mcp-consent',
    })
    const sheet = page.locator('.mcp-consent')
    const scrim = page.locator('.mcp-consent-scrim')
    assert.equal(await scrim.getAttribute('data-overlay'), 'modal')
    assert.equal(await scrim.getAttribute('data-layer'), 'consent')
    assert.equal(await sheet.getAttribute('aria-modal'), 'true')
    assert.equal(await sheet.getAttribute('aria-labelledby'), 'mcp-consent-title')
    assert.equal(await sheet.getAttribute('aria-describedby'), 'mcp-consent-desc')
    assert.equal(
      await page.evaluate(() => document.activeElement === document.querySelector('.mcp-consent')),
      true,
      'the sheet itself has focus when it opens',
    )

    for (const [x, y] of [[4, 4], [990, 590]]) await scrim.click({ position: { x, y } })
    assert.equal(await sheet.count(), 1)
    assert.equal(await page.locator('.sb-mcp-review').count(), 0, 'nothing was decided')
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('mcp-consent')), true, 'the sheet')
    await page.locator('.mcp-consent-check').first().focus()
    await scrim.click({ position: { x: 4, y: 4 } })
    assert.equal(await page.evaluate(() => document.activeElement.type), 'checkbox', 'nor on a control in it')

    // Tab goes through the checkboxes, the list tools and the three decisions.
    const controls = await sheet.evaluate((root) =>
      [...root.querySelectorAll('button:not([disabled]), input:not([disabled])')].map(
        (element) => element.textContent.trim() || element.type,
      ),
    )
    assert.ok(controls.length >= 5, controls.join(' | '))
    assert.equal(controls.at(-1), 'start with 0 approved')
    await sheet.focus()
    const seen = []
    for (let i = 0; i < controls.length; i += 1) {
      await page.keyboard.press('Tab')
      seen.push(
        await page.evaluate(
          () => document.activeElement.textContent.trim() || document.activeElement.type,
        ),
      )
    }
    assert.deepEqual(seen, controls)
    await page.keyboard.press('Tab')
    assert.equal(
      await page.evaluate(() => document.activeElement.type),
      'checkbox',
      'Tab from the last control wraps to the first',
    )
    await page.keyboard.press('Shift+Tab')
    assert.equal(await focused(), 'start with 0 approved')

    // The decisions send what they sent before.
    await page.locator('.mcp-consent-check').first().check()
    await page.getByRole('button', { name: 'start with 1 approved' }).click()
    assert.equal(await sheet.count(), 0)
    assert.equal(await page.locator('.sb-readout').first().textContent(), 'approved 1 server')
  })

  await t.test('consent: Escape cancels and focus returns to the opener', async (t) => {
    const { page, focused } = await openEmbed(t, harness, 'views/mcp-consent', {
      ready: '.mcp-consent',
    })
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.mcp-consent').count(), 0)
    assert.equal(await page.locator('.sb-readout').first().textContent(), 'cancelled')

    // A button of the page has focus when the sheet is asked for again.
    await page.evaluate(() => {
      const opener = document.createElement('button')
      opener.setAttribute('aria-label', 'opener')
      document.body.appendChild(opener)
      opener.focus()
    })
    await page.getByRole('button', { name: 'reopen consent' }).evaluate((element) => element.click())
    await page.locator('.mcp-consent').waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('.mcp-consent').count(), 0)
    assert.equal(await focused(), 'opener')
  })

  await t.test('Ctrl+K does nothing while a dialog is open', async (t) => {
    const { page } = await openEmbed(t, harness, 'views/mcp-consent', {
      ready: '.mcp-consent',
    })
    const palette = page.locator('.palette-backdrop')
    await page.keyboard.press('Control+K')
    await page.keyboard.press('Meta+K')
    assert.equal(await palette.count(), 0)
    assert.equal(await page.locator('.mcp-consent').count(), 1, 'the dialog is still there')
    assert.equal(
      await page.evaluate(() => document.querySelector('.mcp-consent').contains(document.activeElement)),
      true,
    )

    await page.locator('.mcp-consent-check').first().focus()
    await page.keyboard.press('Control+K')
    assert.equal(await palette.count(), 0)
    assert.equal(await page.evaluate(() => document.activeElement.type), 'checkbox')

    // Closed, the key works again.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Control+K')
    await palette.waitFor()
    await page.keyboard.press('Control+K')
    assert.equal(await palette.count(), 0)
  })
})
