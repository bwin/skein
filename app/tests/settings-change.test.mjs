// Settings → General on the real app over the fixture server (stub CLI): each
// of the six controls is changed by a real click or key, saved, and its effect
// is measured where the app shows it; then the same page is reloaded and the
// effect is measured again. The Dictation and About panels are opened too.
//
// The draft at `/` has no transcript and no minimap, so the controls whose
// effect is there are measured on a session, opened by a click on its row.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const dialog = (page) => page.locator('.settings-modal')

async function openSettings(page) {
  await page.locator('.topbar-settings').click()
  await dialog(page).waitFor()
}

async function save(page) {
  await page.locator('.settings-foot .btn-primary').click()
  await dialog(page).waitFor({ state: 'detached' })
}

/** Press a key on a slider, as a keyboard user changes it. */
async function slide(page, id, key) {
  await page.locator(`#${id}`).focus()
  await page.keyboard.press(key)
}

const choose = (page, group, option) =>
  page.getByRole('group', { name: group }).getByRole('button', { name: option, exact: true }).click()

/** Open a fixture session the way a user does: a click on its row in the list. */
async function showSession(page, label) {
  const { id } = ui.fixture.sessions.find((session) => session.label === label)
  const title = await page.evaluate(async (key) => {
    const { useSessionsStore } = await import('/src/sessions.ts')
    return useSessionsStore.getState().sessions.find((session) => session.id === key).title
  }, id)
  await page.locator('.session-list .session-row', { hasText: title }).first().click()
  await page.waitForFunction((key) => location.search.includes(key), id)
}

/** The rendered rail once it has measured its session. */
const railReady = (page) =>
  page.waitForFunction(() => Number(document.querySelector('.session-minimap')?.dataset.minimapMessages) > 0)

const width = async (page, selector) => Math.round((await page.locator(selector).first().boundingBox()).width)
const height = async (page, selector) => Math.round((await page.locator(selector).first().boundingBox()).height)

/**
 * One row per handler in SettingsGeneral.tsx. `session` names the fixture
 * session the effect shows on (none: the draft at `/`); `ready` waits until the
 * effect can be measured; `effect` reads it; `before` and `after` are what it
 * reads with the default and with the changed setting; `control` reads the
 * control's own value, `saved` is that value after the change.
 */
const CASES = [
  {
    name: 'Transcript width',
    session: 'main-turns',
    ready: (page) => page.locator('.transcript').first().waitFor(),
    change: (page) => slide(page, 'settings-transcript-width', 'Home'),
    control: (page) => page.locator('output[for="settings-transcript-width"]').textContent(),
    saved: '40rem · 640px',
    effect: (page) => width(page, '.transcript'),
    before: 757,
    after: 640,
  },
  {
    name: 'Composer width',
    session: null,
    ready: (page) => page.locator('.composer-card').waitFor(),
    change: (page) => slide(page, 'settings-composer-width', 'Home'),
    control: (page) => page.locator('output[for="settings-composer-width"]').textContent(),
    saved: '30rem · 480px',
    effect: (page) => width(page, '.composer-card'),
    before: 760,
    after: 480,
  },
  {
    // At this height the rail is shorter than the transcript at the largest
    // scale, so the scale decides the height of the map.
    name: 'Minimap scale',
    session: 'main-turns',
    height: 500,
    ready: railReady,
    change: (page) => slide(page, 'settings-minimap-scale', 'End'),
    control: (page) => page.locator('output[for="settings-minimap-scale"]').textContent(),
    saved: '0.400× · 1 : 2.5',
    effect: async (page) => ({
      map: await height(page, '.session-minimap-page'),
      window: await page.locator('.session-minimap-window').count(),
    }),
    before: { map: 388, window: 0 },
    after: { map: 534, window: 1 },
  },
  {
    name: 'Minimap map',
    session: 'tools',
    ready: railReady,
    change: (page) => choose(page, 'Minimap map', 'Turns only'),
    control: (page) => page.getByRole('button', { name: 'Turns only', exact: true }).getAttribute('aria-pressed'),
    saved: 'true',
    effect: async (page) => ({
      bands: await page.locator('.session-minimap-band').count(),
      legend: await page.locator('.session-minimap-legend').count(),
    }),
    before: { bands: 4, legend: 1 },
    after: { bands: 0, legend: 0 },
  },
  {
    name: 'Send with',
    session: null,
    ready: openCard,
    change: (page) => choose(page, 'Send with', 'Enter'),
    control: (page) =>
      page.getByRole('group', { name: 'Send with' }).getByRole('button', { name: 'Enter', exact: true }).getAttribute('aria-pressed'),
    saved: 'true',
    effect: async (page) => {
      await page.locator('.composer-input').fill('hello')
      await page.locator('.composer-send .split-button-main').hover()
      const tip = page.getByRole('tooltip')
      await tip.waitFor()
      const text = await tip.textContent()
      await page.mouse.move(0, 0)
      await tip.waitFor({ state: 'detached' })
      return text
    },
    before: 'Send prompt (Ctrl+Enter) · Enter adds a line',
    after: 'Send prompt (Enter) · Shift+Enter adds a line',
  },
  {
    name: 'Wide minimap',
    session: 'main-turns',
    ready: railReady,
    change: (page) => page.getByRole('checkbox', { name: 'Wide minimap' }).click(),
    control: (page) => page.getByRole('checkbox', { name: 'Wide minimap' }).isChecked(),
    saved: true,
    effect: (page) => width(page, '.session-minimap'),
    // The rail includes the 15px turn-number lane.
    before: 83,
    after: 147,
  },
]

for (const item of CASES) {
  test(`${item.name}: Save changes what the app shows, and a reload keeps it`, async (t) => {
    const page = await openPage(t, ui.browser, ui.fixture.url, { height: item.height ?? 900, ready: '.session-list .session-row' })
    const look = async () => {
      if (item.session) await showSession(page, item.session)
      await item.ready(page)
      return item.effect(page)
    }
    const before = await look()
    assert.deepEqual(before, item.before, 'the default')

    await page.goto(ui.fixture.url)
    await openSettings(page)
    await item.change(page)
    assert.deepEqual(await item.control(page), item.saved, 'the control shows the change')
    await save(page)
    const after = await look()
    assert.deepEqual(after, item.after, 'the effect after Save')

    await page.reload()
    await item.ready(page)
    assert.deepEqual(await item.effect(page), after, 'the same after a reload')
    await openSettings(page)
    assert.deepEqual(await item.control(page), item.saved, 'the control keeps the saved value')
  })
}

async function openSection(page, name) {
  await openSettings(page)
  const item = page.locator('.settings-nav-item', { hasText: name })
  await item.click()
  assert.equal(await item.getAttribute('aria-current'), 'page')
}

const panel = (page) => page.locator('.settings-content .dictation-panel')
const panelTitle = (page) => panel(page).locator('.dictation-panel-title').textContent()

test('Dictation in the browser: the panel says it is not available here', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-card' })
  await openSection(page, 'Dictation')
  await panel(page).waitFor()
  assert.equal(await panel(page).getAttribute('class'), 'dictation-panel is-unavailable')
  assert.equal(await panelTitle(page), 'local dictation·not available here')
  assert.match(await panel(page).locator('.dictation-panel-note').textContent(), /^Local dictation runs in the desktop app/)
  assert.equal(await panel(page).locator('button').count(), 0, 'nothing to install')
})

test('Dictation over a fixture bridge: download installs the model and the panel says ready', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-card' })
  // The desktop bridge as the fixture kit gives it: no microphone, no network.
  await page.evaluate(async () => {
    const { seedSttBridge, STT_STATUS } = await import('/src/fixture-kit/stt-bridge.ts')
    seedSttBridge(STT_STATUS.missing)
  })
  await openSection(page, 'Dictation')
  await page.locator('.settings-content .dictation-panel.is-missing').waitFor()
  assert.equal(await panelTitle(page), 'local dictation~68 MB·runs on this device')
  await panel(page).getByRole('button', { name: 'download' }).click()
  await page.locator('.settings-content .dictation-panel.is-ready').waitFor()
  assert.equal(await panelTitle(page), 'local dictation68.0 MB·ready')
  assert.equal(await panel(page).locator('.dictation-panel-actions').textContent(), 'installed on this device')
})

test('About shows the version and the loopback note', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-card' })
  await openSection(page, 'About')
  assert.deepEqual(await page.locator('.settings-content .settings-label').allTextContents(), [
    'Skein 0.1 · local prototype',
    'Loopback only',
  ])
  const notes = await page.locator('.settings-content .settings-note').allTextContents()
  assert.match(notes[0], /^Sessions are read from ~\/\.claude\/projects\./)
  assert.match(notes[1], /^The API rejects non-loopback Host headers/)
})
