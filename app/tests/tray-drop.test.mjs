// Files dragged over the composer and dropped on it, on the real draft route.
// The drag is dispatched as the browser would: dragenter, dragover, then drop
// or dragleave, with a DataTransfer that holds files. The uploads go to the
// fixture server, which keeps them in its temporary attachment folder.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { chips, openCard, serverSide, trayIds } from './unsent-page.mjs'

const ui = useFixtureBrowser()

/** A DataTransfer in the page with two text files, as a drag from the desktop. */
const filesDrag = (page) =>
  page.evaluateHandle(() => {
    const data = new DataTransfer()
    data.items.add(new File(['some notes'], 'notes.txt', { type: 'text/plain' }))
    data.items.add(new File(['a plan'], 'plan.txt', { type: 'text/plain' }))
    return data
  })

async function openDraft(t) {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-card', calls: true })
  await openCard(page)
  return page
}

const highlighted = (page) =>
  card(page).evaluate((node) => node.classList.contains('is-dragging'))
const uploads = (page) => page.calls.named(/^POST \/attachments$/)

/**
 * The pointer comes in over the prompt and moves on it. Returns whether the
 * page took the dragover, which is what lets the browser drop there at all. (A
 * DataTransfer made by a script keeps its dropEffect at 'none', so the 'copy'
 * the composer sets cannot be read back.)
 */
async function dragOver(page, dataTransfer) {
  await field(page).dispatchEvent('dragenter', { dataTransfer })
  const taken = await field(page).evaluate(
    (node, data) =>
      !node.dispatchEvent(new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true })),
    dataTransfer,
  )
  await page.locator('.composer-card.is-dragging').waitFor()
  return taken
}

test('files dragged over the prompt light the card up and are taken; the drop uploads them as chips', async (t) => {
  const page = await openDraft(t)
  const dataTransfer = await filesDrag(page)
  assert.equal(await dragOver(page, dataTransfer), true, 'the dragover is taken, so a drop is allowed')
  assert.deepEqual(uploads(page), [], 'nothing is uploaded before the drop')

  await field(page).dispatchEvent('drop', { dataTransfer })
  await page.waitForFunction(
    () => document.querySelectorAll('.composer-card .attachment-chip.is-ready').length === 2,
  )
  assert.equal(await highlighted(page), false, 'the drop puts the highlight away')
  assert.deepEqual(
    (await chips(page)).map(([name]) => name),
    ['notes.txt', 'plan.txt'],
  )
  assert.deepEqual(uploads(page), ['POST /attachments', 'POST /attachments'])
  const ids = await trayIds(page)
  const stored = fs.readdirSync(serverSide(ui.fixture).folder, { recursive: true }).join('\n')
  for (const id of ids) assert.match(stored, new RegExp(id), `${id} is in the server's temporary folder`)
})

test('a drag that leaves the prompt puts the highlight away and adds nothing', async (t) => {
  const page = await openDraft(t)
  const dataTransfer = await filesDrag(page)
  await dragOver(page, dataTransfer)
  await field(page).dispatchEvent('dragleave', { dataTransfer })
  await page.locator('.composer-card.is-dragging').waitFor({ state: 'detached' })
  assert.equal(await page.locator('.composer-card .attachment-chip').count(), 0)
  assert.deepEqual(uploads(page), [])
})
