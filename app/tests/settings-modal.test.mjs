// Settings: the dialog is the shared Modal, so Escape closes it from any control
// and focus goes back to the opener; the sliders and the button groups are
// RangeField and Segmented; the dictation setup is one panel. Edits reach the
// settings on Save only. The focus stories hold an opener that stays mounted;
// what the user does with the dialog itself runs on the real route at `/`.
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { openStory } from './helpers/gallery.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { duplicateIds } from './helpers/page-probes.mjs'
import { openPage } from './helpers/page-watch.mjs'

const ui = useFixtureBrowser()

const story = (t, id, options) => openStory(t, ui.browser, ui.fixture.url, id, options)
const dialog = (page) => page.locator('.settings-modal')

/** Modal puts focus back in a passive-effect cleanup, after the dialog is gone. */
async function expectFocusOn(page, element, label) {
  const handle = await element.elementHandle()
  await page.waitForFunction((node) => document.activeElement === node, handle).catch(() => {
    throw new Error(`${label}: focus did not return to the opener`)
  })
}

async function openFromOpener(page) {
  const opener = page.locator('[data-demo="open settings"]')
  await opener.focus()
  await opener.click()
  await dialog(page).waitFor()
  return opener
}

// One entry per kind of control in the dialog; each is focused, then Escape.
const ON_NEW_SESSIONS = {
  'text field': '.settings-input',
  'model select': '#settings-model',
  'effort reset key': '.effort-key',
  'effort bar': '.effort-bar >> nth=2',
  'permission select': '.session-settings .settings-select >> nth=1',
}
const ON_GENERAL = {
  'segmented button': '.ui-seg-btn >> nth=1',
  checkbox: '.settings-checkbox',
  'range slider': '#settings-transcript-width',
  'section rail': '.settings-nav-item >> nth=3',
  'close button': '.settings-head .btn',
  'reset button': '.settings-foot .text-button',
  'save button': '.settings-foot .btn-primary',
}

const openSection = async (page, name) => {
  const item = page.locator('.settings-nav-item', { hasText: name })
  await item.click()
  assert.equal(await item.getAttribute('aria-current'), 'page')
}

// Below 720 px the section rail runs across the top of the dialog.
for (const width of [1440, 800, 480]) {
  test(`at ${width} the dialog fits the window, opens on the first field and Escape closes it from every control`, async (t) => {
    const page = await story(t, 'views/settings-focus', { width })
    for (const [name, selector] of Object.entries({ ...ON_GENERAL, ...ON_NEW_SESSIONS })) {
      const opener = await openFromOpener(page)
      const box = await dialog(page).boundingBox()
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= 900, `${name}: inside the window`)
      assert.equal(
        await page.evaluate(() => document.activeElement === document.querySelector('.settings-content .ui-seg-btn')),
        true,
        `${name}: the first field has focus on open`,
      )
      if (name in ON_NEW_SESSIONS) await openSection(page, 'New sessions')
      await page.locator(selector).first().focus()
      await page.keyboard.press('Escape')
      await dialog(page).waitFor({ state: 'detached' })
      await expectFocusOn(page, opener, name)
    }
  })
}

test('Cancel, the close button, the backdrop and Save return focus to the opener', async (t) => {
  const page = await story(t, 'views/settings-focus')
  for (const way of ['cancel', 'close', 'backdrop', 'save']) {
    const opener = await openFromOpener(page)
    if (way === 'cancel') await page.locator('.settings-foot .btn:not(.btn-primary)').click()
    if (way === 'close') await page.locator('.settings-head .btn').click()
    if (way === 'save') await page.locator('.settings-foot .btn-primary').click()
    if (way === 'backdrop') await page.mouse.click(4, 4)
    await dialog(page).waitFor({ state: 'detached' })
    await expectFocusOn(page, opener, way)
  }
})

test('a press inside the dialog does not close it, and Tab stays inside', async (t) => {
  const page = await story(t, 'views/settings-focus')
  await openFromOpener(page)
  await page.locator('.settings-title').click()
  assert.equal(await dialog(page).count(), 1)
  const inside = () => page.evaluate(() => Boolean(document.activeElement?.closest('.settings-modal')))
  await page.locator('.settings-foot .btn-primary').focus()
  await page.keyboard.press('Tab')
  assert.equal(await inside(), true, 'Tab from the last control wraps')
  await page.locator('.settings-head .btn').focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Shift+Tab')
  assert.equal(await inside(), true, 'Shift+Tab never leaves the dialog')
  const dialogCount = await page.locator('[role="dialog"]').count()
  assert.equal(dialogCount, 1, 'one dialog node')
})

test('sliders are RangeField and button groups are Segmented, one node per id', async (t) => {
  const page = await story(t, 'views/settings-modal', { variant: 'general' })
  await dialog(page).waitFor()
  // Every slider of the dialog is the input of a RangeField, with its readout.
  const sliders = await page.locator('.settings-modal input[type="range"]').evaluateAll((all) =>
    all.map((input) => [input.className, input.parentElement.className, input.nextElementSibling?.className]),
  )
  assert.deepEqual(sliders, Array(4).fill(['ui-range', 'ui-range-row', 'ui-range-readout']))
  // Every pressed-button group is a Segmented group.
  const groups = await page.locator('.settings-modal [aria-pressed]').evaluateAll((all) => [
    ...new Set(all.map((button) => button.closest('[role="group"]'))),
  ].map((group) => group?.className ?? 'no group'))
  assert.deepEqual(groups, ['ui-seg', 'ui-seg', 'ui-seg'])
  assert.deepEqual(await duplicateIds(page), [], 'no id is used twice')
  for (const id of ['settings-transcript-width', 'settings-composer-width', 'settings-queue-visible-rows', 'settings-minimap-scale']) {
    const input = page.locator(`#${id}`)
    const readout = page.locator(`output[for="${id}"]`)
    assert.equal(await input.getAttribute('aria-valuetext'), (await readout.textContent()).trim())
  }
  // Each group names itself through its label.
  for (const label of ['Send with', 'Minimap map', 'Turn numbers']) {
    assert.equal(await page.getByRole('group', { name: label }).count(), 1, label)
  }
  assert.match(await page.locator('#settings-queue-visible-rows').getAttribute('aria-valuetext'), /^\d+ rows$/)
})

/** Settings on the real route, opened from the titlebar. */
async function openSettings(page) {
  await page.locator('.topbar-settings').click()
  await dialog(page).waitFor()
}

/** What the controls changed below show: turn lane, rows, folder, model, effort. */
async function shown(page) {
  const turns = await page.getByRole('button', { name: 'Visible', exact: true }).getAttribute('aria-pressed')
  const rows = await page.locator('output[for="settings-queue-visible-rows"]').textContent()
  await openSection(page, 'New sessions')
  const folder = await page.locator('.settings-input').inputValue()
  const model = await page.locator('#settings-model').inputValue()
  const effort = await page.locator('.settings-modal .effort-bar[aria-checked="true"]').evaluateAll((all) => all.map((bar) => bar.ariaLabel))
  return { turns, rows, folder, model, effort }
}

test('edits reach the settings on Save and not before; Cancel discards', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-card' })
  const folder = path.join(ui.fixture.tempDir, 'fixture', 'workspaces')
  await openSettings(page)
  const before = await shown(page)
  await openSection(page, 'General')
  await page.getByRole('button', { name: 'Visible', exact: true }).click()
  await openSection(page, 'New sessions')
  await page.locator('.settings-input').fill(folder)
  await openSection(page, 'General') // what was changed elsewhere stays
  assert.equal(await page.getByRole('button', { name: 'Visible', exact: true }).getAttribute('aria-pressed'), 'true')
  await page.locator('#settings-queue-visible-rows').focus()
  await page.keyboard.press('End')
  assert.equal(await page.locator('output[for="settings-queue-visible-rows"]').textContent(), '8 rows')
  await page.locator('.settings-foot .btn:not(.btn-primary)').click()
  await dialog(page).waitFor({ state: 'detached' })
  await openSettings(page)
  assert.deepEqual(await shown(page), before, 'Cancel kept nothing')

  await openSection(page, 'General')
  await page.getByRole('button', { name: 'Visible', exact: true }).click()
  await openSection(page, 'New sessions')
  await page.locator('.settings-input').fill(folder)
  await page.locator('#settings-model').selectOption('haiku')
  await page.locator('.settings-modal .effort-bar').nth(3).click()
  await page.locator('.settings-foot .btn-primary').click()
  await dialog(page).waitFor({ state: 'detached' })
  await openSettings(page)
  assert.deepEqual(await shown(page), { ...before, turns: 'true', folder, model: 'haiku', effort: ['Xhigh'] })
})

test('new sessions has the folder, then the group, and warns on bypass', async (t) => {
  const page = await story(t, 'views/settings-modal', { variant: 'new-sessions' })
  await dialog(page).waitFor()
  // The story clicks the section rail itself, a few frames after it mounts.
  await page.locator('.settings-section-title', { hasText: 'new sessions' }).waitFor()
  assert.deepEqual(
    await page.locator('.settings-nav-item').allTextContents(),
    ['General', 'New sessions', 'Dictation', 'About'],
  )
  assert.deepEqual(
    await page.locator('.settings-content .settings-label').allTextContents(),
    ['Default working directory', 'Default model', 'Default effort', 'Permission mode for new sessions'],
  )
  const mode = page.getByRole('combobox', { name: 'Permission mode for new sessions' })
  const values = await mode.locator('option').evaluateAll((o) => o.map((n) => n.value))
  assert.deepEqual(values, ['acceptEdits', 'default', 'bypassPermissions'])
  assert.equal(await page.locator('.settings-warning').count(), 0)
  await mode.selectOption('bypassPermissions')
  assert.match(await page.locator('.settings-warning').textContent(), /^bypassPermissions starts new sessions with every tool enabled/)
  assert.equal(await page.locator('#settings-model option[value=""]').isDisabled(), false)
})

test('the model catalogue age stays relative', async (t) => {
  const page = await story(t, 'controls/model-select')
  const status = page.locator('.model-select-status')
  await status.waitFor()
  assert.match(await status.textContent(), /cached (just now|\d+m ago)/)
})

// What each state looks like and does is tested on the real route, in
// settings-change.test.mjs and dictation-flow.test.mjs; this is that all six
// are the one panel.
test('every dictation state is the same panel', async (t) => {
  const states = ['unavailable', 'missing', 'installing', 'unmanaged', 'error', 'ready']
  const page = await story(t, 'controls/dictation-setup', { variant: 'ready' })
  for (const variant of states) {
    await page.goto(`${ui.fixture.url}?storybook=1&embed=controls/dictation-setup&v=${variant}`)
    const panel = page.locator('.settings-dictation .dictation-panel')
    await panel.waitFor()
    assert.equal(await panel.count(), 1, variant)
    assert.equal(await panel.getAttribute('role'), 'group')
    assert.equal(await page.locator('.settings-dictation > .settings-note').count(), 1, `${variant}: one footnote`)
    assert.match(await panel.locator('.dictation-panel-title').textContent(), /^local dictation/)
  }
})

test('while Settings is open Ctrl+, and Ctrl+K do nothing, and Escape closes it', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-input' })
  await page.locator('.composer-input').focus()
  await page.keyboard.press('Control+,')
  await dialog(page).waitFor()
  await page.keyboard.press('Control+,')
  await page.keyboard.press('Control+K')
  // A later key: once Tab has moved the focus, the two before it were handled.
  const start = await page.evaluate(() => document.activeElement.outerHTML)
  await page.keyboard.press('Tab')
  await page.waitForFunction((was) => document.activeElement.outerHTML !== was, start)
  assert.equal(await dialog(page).count(), 1)
  assert.equal(await page.locator('.palette-input').count(), 0, 'the palette stays closed')
  await page.keyboard.press('Escape')
  await dialog(page).waitFor({ state: 'detached' })
})
