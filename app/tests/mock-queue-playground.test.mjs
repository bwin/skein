// The queue playground of the mock gallery shows a row being sent: `send` marks
// the row the app sends next as sending, `accept` takes it out of the queue.
// A click on a button of the bar leaves the composer card as it is and keeps
// the focus where it was; any other press outside the card folds it. Everything
// is local; `openMock` fails on any API request.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openMock } from './helpers/gallery.mjs'

const ui = useFixtureBrowser()

const SENDING = '0 queued · sending 1 now'

const open = (t, width, scenario = 'queue-playground') =>
  openMock(t, ui.browser, ui.fixture.url, scenario, { width })
const control = (page, name, group = 'Set queue size') =>
  page.getByRole('group', { name: group }).getByRole('button', { name, exact: true })
const head = (page) => page.locator('[data-playground="queue"] .composer-queue-summary')
const states = (page) =>
  page.locator('[data-playground="queue"] .composer-queue-state').allTextContents()
const card = (page) => page.locator('.mock-playground .composer-card')
const cardState = (page) => card(page).getAttribute('data-composer-state')

/** Clicks `steps` and waits until the head reads `text`, with the card still open. */
async function reach(page, steps, text) {
  for (const step of steps) await control(page, step).click()
  await head(page).filter({ hasText: text }).waitFor()
  assert.equal(await head(page).textContent(), text)
  assert.equal(await cardState(page), 'expanded', `card open after ${steps.join(', ')}`)
}

const uncut = (page) => head(page).evaluate((node) => node.scrollWidth <= node.clientWidth)

test('queue playground: send shows the last runnable row as sending, accept takes it out, a failed row disables send', async (t) => {
  const page = await open(t, 1440)
  await reach(page, ['0', 'add', 'send'], SENDING)
  assert.ok(await uncut(page), 'head uncut')
  assert.deepEqual(await states(page), ['sending'])
  await control(page, 'accept').waitFor()

  await control(page, 'accept').click()
  await page.locator('.composer-queue-row').first().waitFor({ state: 'detached' })
  assert.equal(await control(page, 'send').isDisabled(), true, 'nothing left to send')

  await reach(page, ['3', 'send'], '1 queued · 1 paused · paused waits for resume')
  assert.deepEqual(await states(page), ['sending', 'queued', 'paused'])
  await reach(page, ['0', 'add', 'add', 'pause', 'send'], '0 queued · 1 paused · sending 1 now')

  await control(page, '8').click()
  await page.locator('.composer-queue-row.is-failed').waitFor({ state: 'attached' })
  assert.equal(await control(page, 'send').isDisabled(), true, 'a failed row holds the queue')
})

test('queue playground: the sending head is not cut at 480 wide', async (t) => {
  const page = await open(t, 480)
  await reach(page, ['0', 'add', 'send'], SENDING)
  assert.ok(await uncut(page), 'head uncut')
})

// [group, button, what the bar's readout says after it]; a null readout is a
// disabled button, whose press the next step's readout waits past.
const QUEUE = 'Set queue size'
const BAR_STEPS = {
  'queue-playground': [
    [QUEUE, '0', 'set 0 queued prompts'],
    [QUEUE, 'add', 'added one runnable prompt above the paused group'],
    [QUEUE, 'send', 'sending the next prompt'],
    [QUEUE, 'accept', 'accepted the sent prompt · left the queue'],
    [QUEUE, '3', 'set 3 queued prompts'],
    [QUEUE, 'pause', 'paused the first runnable prompt'],
    [QUEUE, 'resume', 'resumed a paused prompt · moved to the runnable bottom'],
    [QUEUE, '8', 'set 8 queued prompts'],
    [QUEUE, 'add', null],
    ['Visible queue rows', '2', 'visible rows · 2'],
    ['Visible queue rows', '8', 'visible rows · 8'],
    ['Visible queue rows', '5', 'visible rows · 5'],
  ],
  'attachment-playground': [
    ['Set attachment count', '0', 'set 0 attachments'],
    ['Set attachment count', 'add', 'added spool-sketch.png'],
    ['Set attachment count', '8', 'set 8 attachments'],
    ['Set attachment count', '3', 'set 3 attachments'],
  ],
}

test('composer playgrounds: each bar button leaves the card open and the focus in the prompt; a press elsewhere outside folds the card', async (t) => {
  for (const [scenario, steps] of Object.entries(BAR_STEPS)) {
    const page = await open(t, 1440, scenario)
    const prompt = card(page).locator('textarea')
    await prompt.click()
    for (const [group, name, readout] of steps) {
      await control(page, name, group).click({ force: readout === null })
      if (readout === null) continue
      await page.locator('.mock-playground-last').filter({ hasText: readout }).waitFor()
      assert.equal(await cardState(page), 'expanded', `${scenario}: card open after ${name}`)
      assert.ok(await prompt.evaluate((node) => node === document.activeElement), `${scenario}: focus after ${name}`)
    }
    await page.locator('.mock-playground-note').click()
    await page.locator('.mock-playground .composer-card[data-composer-state="compact"]').waitFor()
  }
})

const box = (locator) => locator.evaluate((node) => {
  const { left, top, width } = node.getBoundingClientRect()
  return { left, top, width }
})

test('queue playground: the bar counts rows, and send keeps its width and the next button in place at 1440 and 480', async (t) => {
  for (const width of [1440, 480]) {
    const page = await open(t, width)
    await reach(page, ['0', 'add'], '1 queued · runs after the current turn')
    const next = control(page, '2', 'Visible queue rows')
    const before = [await box(control(page, 'send')), await box(next)]
    await reach(page, ['send'], SENDING)
    assert.equal(await page.locator('.mock-playground-count').textContent(), '1 / 8 rows · 5 rows')
    const after = [await box(control(page, 'accept')), await box(next)]
    assert.deepEqual(after, [{ ...after[0], width: before[0].width }, before[1]], `at ${width}`)
  }
})
