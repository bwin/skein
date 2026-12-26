// "Send with: Enter" on a session over the fixture server (stub CLI). What was
// sent is read from the requests the page made. A key that must not send is
// followed by a real send of a different text: that send arriving alone proves
// the earlier key sent nothing. Each test uses its own session, so no turn of
// an earlier test is still running and holds a prompt back in the queue.
import test from 'node:test'
import assert from 'node:assert/strict'
import { field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard } from './unsent-page.mjs'

const ui = useFixtureBrowser()

const ENTER_SENDS = { 'skein.settings': JSON.stringify({ sendShortcut: 'enter' }) }

/** The composer of fixture session `index`, open and focused. */
async function openSession(t, index, options = {}) {
  const { id } = ui.fixture.sessions[index]
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`, { calls: true, ready: '.composer-card', ...options })
  await openCard(page)
  await field(page).click()
  return page
}

/** Press Enter and return the texts sent once the first send has gone out. */
async function sendWithEnter(page) {
  const sent = page.waitForRequest((request) => request.method() === 'POST' && request.url().endsWith('/send'))
  await field(page).press('Enter')
  await sent
  return page.calls.bodies('/send').map(({ text }) => text)
}

test('with Send with set to Enter in Settings, Enter sends the prompt and empties the field', async (t) => {
  const page = await openSession(t, 0)
  await page.locator('.topbar-settings').click()
  await page.getByRole('group', { name: 'Send with' }).getByRole('button', { name: 'Enter', exact: true }).click()
  await page.locator('.settings-foot .btn-primary').click()
  await page.locator('.settings-modal').waitFor({ state: 'detached' })
  await openCard(page)
  await field(page).fill('sent by enter')
  assert.deepEqual(await sendWithEnter(page), ['sent by enter'])
  await page.waitForFunction(() => document.querySelector('.composer-input').value === '')
})

test('Shift+Enter adds a line and sends nothing; Enter then sends both lines', async (t) => {
  const page = await openSession(t, 1, { stored: ENTER_SENDS })
  await field(page).fill('first line')
  await field(page).press('Shift+Enter')
  await page.keyboard.type('second line')
  assert.equal(await field(page).inputValue(), 'first line\nsecond line')
  assert.deepEqual(await sendWithEnter(page), ['first line\nsecond line'])
})

test('Alt+Enter neither sends nor changes the text', async (t) => {
  const page = await openSession(t, 2, { stored: ENTER_SENDS })
  await field(page).fill('alt held')
  await field(page).press('Alt+Enter')
  assert.equal(await field(page).inputValue(), 'alt held')
  await field(page).fill('the real send')
  assert.deepEqual(await sendWithEnter(page), ['the real send'])
})

// The IME is driven through the DevTools protocol, as an input method drives
// Chromium: `Input.imeSetComposition` opens a composition in the focused
// prompt, and a key press during it reaches the page as a keydown with
// `key: 'Enter'` and `isComposing: true`.
test('Enter during an IME composition sends nothing and keeps the composed text', async (t) => {
  const page = await openSession(t, 3, { stored: ENTER_SENDS })
  const cdp = await page.context().newCDPSession(page)
  await page.evaluate(() => {
    window.composingEnter = []
    document.querySelector('.composer-input').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') window.composingEnter.push(event.isComposing)
    })
  })
  await cdp.send('Input.imeSetComposition', { text: 'かな', selectionStart: 2, selectionEnd: 2 })
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
  assert.deepEqual(await page.evaluate(() => window.composingEnter), [true], 'the page saw one Enter, while composing')
  assert.equal(await field(page).inputValue(), 'かな')
  await cdp.send('Input.insertText', { text: 'かな' })
  await field(page).fill('after the composition')
  assert.deepEqual(await sendWithEnter(page), ['after the composition'])
})
