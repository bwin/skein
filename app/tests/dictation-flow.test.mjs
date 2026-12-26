// Dictation on the real draft route `/` over a bridge the test answers: the mic
// held with the pointer (start, stop, cancel), the dictated text written at the
// caret, the error texts, the audio chunks of a fake stream, and the buttons of
// Settings → Dictation in each state of the model.
//
// No microphone and no model: `window.skeinStt` is a recorder installed before
// the app loads, and `getUserMedia` never answers unless the test queues an
// answer (a DOMException, an Error, or a tone made in the page).
import test from 'node:test'
import assert from 'node:assert/strict'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { countListeners, liveListeners } from './helpers/page-probes.mjs'
import { field } from './composer-page.mjs'
import { openCard } from './unsent-page.mjs'

const ui = useFixtureBrowser()

/**
 * Runs in the page before the app: the bridge and its control `window.stt`.
 * `stt.status` answers every modelStatus (React's strict mode reads it twice on
 * a mount): a key of STT_STATUS, or `{ reject, plain }` to fail with an Error
 * (or the bare value). `stt.mic` answers getUserMedia in turn: `'tone'`, `{ name }` for a
 * DOMException, `{ message }` for an Error; none left: it never answers.
 */
function installBridge({ statuses, initial }) {
  const listeners = {}
  const on = (type) => (listener) => {
    ;(listeners[type] ??= new Set()).add(listener)
    return () => listeners[type].delete(listener)
  }
  const stt = {
    calls: [],
    model: [],
    audio: [],
    status: initial,
    start: { ok: true },
    download: { ok: true },
    cancelDownload: { ok: true },
    mic: [],
    session: null,
    emit: (type, event) => listeners[type]?.forEach((listener) => listener({ type, sessionId: stt.session, ...event })),
  }
  const answer = (value) => {
    if (typeof value === 'string') return Promise.resolve(statuses[value])
    if (value?.reject === undefined) return Promise.resolve(value)
    return Promise.reject(value.plain ? value.reject : new Error(value.reject))
  }
  const named = (id) => (id === stt.session ? '' : ' (another session)')
  const model = (name, value) => () => {
    stt.model.push(name)
    return answer(value())
  }
  window.stt = stt
  window.skeinStt = {
    available: () => answer(stt.status),
    modelStatus: model('modelStatus', () => stt.status),
    downloadModel: model('downloadModel', () => stt.download),
    cancelModelDownload: model('cancelModelDownload', () => stt.cancelDownload),
    deleteModel: model('deleteModel', () => ({ ok: true })),
    onModelProgress: on('model-progress'),
    start: (id) => {
      stt.session = id
      stt.calls.push('start')
      return answer(stt.start)
    },
    audio: (id, samples) => stt.audio.push(`${samples.length}${named(id)}`),
    stop: (id) => stt.calls.push(`stop${named(id)}`),
    cancel: (id) => stt.calls.push(`cancel${named(id)}`),
    onPartial: on('partial'),
    onFinal: on('final'),
    onState: on('state'),
    onError: on('error'),
    onCancelled: on('cancelled'),
  }
  Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
    configurable: true,
    value: () => {
      stt.calls.push('getUserMedia')
      const next = stt.mic.shift()
      if (!next) return new Promise(() => {})
      if (next === 'tone') {
        const context = new AudioContext()
        const tone = context.createOscillator()
        const out = context.createMediaStreamDestination()
        tone.connect(out)
        tone.start()
        return Promise.resolve(out.stream)
      }
      return Promise.reject(next.name ? new DOMException('fake device', next.name) : new Error(next.message))
    },
  })
}

/** The draft at `/` with the bridge in place from the first script on. */
async function openDraft(t, initial = 'ready', { listeners = false } = {}) {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-card' })
  const statuses = await page.evaluate(() => import('/src/fixture-kit/stt-bridge.ts').then((kit) => kit.STT_STATUS))
  if (listeners) await page.addInitScript(countListeners)
  await page.addInitScript(installBridge, { statuses, initial })
  await page.reload()
  await openCard(page)
  return page
}

const mic = (page) => page.locator('.composer-card .mic-button')
const stt = (page, expression) => page.evaluate(expression)
const calls = (page) => stt(page, () => [...window.stt.calls])
const forget = (page) => stt(page, () => window.stt.calls.splice(0))
const emit = (page, type, event) => page.evaluate(([kind, data]) => window.stt.emit(kind, data), [type, event])
const phase = (page, name) => page.locator(`.composer-card .mic-button[data-phase="${name}"]`).waitFor()
const opened = (page) => page.waitForFunction(() => window.stt.calls.includes('getUserMedia'))

/** Press the left button on the mic and keep it down. */
async function hold(page) {
  const box = await mic(page).boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
}

const selection = (page) => field(page).evaluate((element) => [element.selectionStart, element.selectionEnd])

/** Type the text, then put the caret or the selection where `range` says. */
async function prepare(page, text, range) {
  await field(page).fill(text)
  await field(page).evaluate((element, [start, end]) => element.setSelectionRange(start, end), range)
  assert.deepEqual(await selection(page), range, 'the caret before the hold')
}

test('holding the mic starts, releasing stops, and the phases follow the bridge', async (t) => {
  const page = await openDraft(t)
  await prepare(page, 'hello', [5, 5])
  await hold(page)
  await opened(page)
  await phase(page, 'loading')
  assert.equal(await mic(page).getAttribute('aria-pressed'), 'true')
  await emit(page, 'partial', { seq: 1, text: 'new', audioMs: 100, decodeMs: 5 })
  await phase(page, 'listening')
  assert.equal(await field(page).inputValue(), 'hello new', 'the partial is shown in place')
  assert.equal(await field(page).getAttribute('readonly'), '', 'the prompt is read-only while dictating')
  await page.mouse.up()
  await phase(page, 'finalizing')
  assert.deepEqual(await calls(page), ['start', 'getUserMedia', 'stop'], 'one start, the mic, one stop of the same session')
  await emit(page, 'final', { text: 'new words', audioMs: 900, decodeMs: 20, reason: 'stop', partials: 1, firstPartialMs: 100 })
  await phase(page, 'idle')
  assert.equal(await field(page).inputValue(), 'hello new words')
  assert.equal(await field(page).getAttribute('readonly'), null)
})

/**
 * Where the dictated text goes: `range` is the caret or selection before the
 * hold, `value` the prompt after the final, `caret` where the caret ends.
 * The partial shows the same text as the final while the mic is held.
 */
const PLACES = [
  { name: 'an empty prompt', text: '', range: [0, 0], value: 'new words', caret: 9 },
  { name: 'the start, before a word', text: 'world', range: [0, 0], value: 'new words world', caret: 9 },
  { name: 'the end, after a word', text: 'hello', range: [5, 5], value: 'hello new words', caret: 15 },
  { name: 'the end, after a space', text: 'hello ', range: [6, 6], value: 'hello new words', caret: 15 },
  { name: 'between two words, before the space', text: 'hello world', range: [5, 5], value: 'hello new words world', caret: 15 },
  { name: 'between two words, after the space', text: 'hello world', range: [6, 6], value: 'hello new words world', caret: 15 },
  { name: 'inside a word', text: 'helloworld', range: [5, 5], value: 'hello new words world', caret: 15 },
  { name: 'over a selected word', text: 'hello big world', range: [6, 9], value: 'hello new words world', caret: 15 },
  { name: 'a padded final, trimmed', text: 'hello', range: [5, 5], spoken: '  new words  ', value: 'hello new words', caret: 15 },
  { name: 'an empty final keeps the prompt', text: 'hello', range: [2, 2], spoken: '   ', value: 'hello', caret: null },
]

test('the dictated text is written at the caret with one space on each side where needed', async (t) => {
  const page = await openDraft(t)
  for (const [index, place] of PLACES.entries()) {
    const spoken = place.spoken ?? 'new words'
    await prepare(page, place.text, place.range)
    await forget(page)
    await hold(page)
    await opened(page)
    await emit(page, 'partial', { seq: 1, text: spoken, audioMs: 100, decodeMs: 5 })
    await page.waitForFunction((value) => document.querySelector('.composer-input').value === value, place.value)
    await page.mouse.up()
    await emit(page, 'final', { text: spoken, audioMs: 900, decodeMs: 20, reason: 'stop', partials: 1, firstPartialMs: 100 })
    await phase(page, 'idle')
    assert.equal(await field(page).inputValue(), place.value, `${index}: ${place.name}`)
    if (place.caret === null) continue
    await page.waitForFunction(
      (at) => document.activeElement?.classList.contains('composer-input') && document.activeElement.selectionStart === at,
      place.caret,
    )
    assert.deepEqual(await selection(page), [place.caret, place.caret], `${index}: ${place.name}, the caret after the text`)
  }
})

test('Escape during a pointer hold cancels: the prompt and the selection come back, no listener is left', async (t) => {
  const page = await openDraft(t, 'ready', { listeners: true })
  await prepare(page, 'hello big world', [6, 9])
  const before = await liveListeners(page)
  await hold(page)
  await opened(page)
  await emit(page, 'partial', { seq: 1, text: 'new words', audioMs: 100, decodeMs: 5 })
  await page.waitForFunction(() => document.querySelector('.composer-input').value === 'hello new words world')
  await page.keyboard.press('Escape')
  await phase(page, 'idle')
  assert.equal(await field(page).inputValue(), 'hello big world', 'the prompt as it was')
  await page.waitForFunction(() => document.activeElement?.classList.contains('composer-input') && document.activeElement.selectionEnd === 9)
  assert.deepEqual(await selection(page), [6, 9], 'the selection as it was')
  await page.mouse.up()
  // The next hold's start comes after anything the release could have sent.
  await hold(page)
  await opened(page)
  assert.deepEqual(await calls(page), ['start', 'getUserMedia', 'cancel', 'start', 'getUserMedia'], 'the release stops nothing')
  await page.keyboard.press('Escape')
  await phase(page, 'idle')
  await page.mouse.up()
  assert.deepEqual(await liveListeners(page), before, 'the same window and document listeners as before the holds')
})

/**
 * Each way a hold fails and the text the mic's status tooltip shows then.
 * `setup` runs in the page before the press; `after` is sent once the mic is asked for.
 */
const FAILURES = [
  {
    name: 'microphone permission denied',
    setup: { mic: [{ name: 'NotAllowedError' }] },
    error: 'Microphone permission was denied. Windows: Settings → Privacy → Microphone → allow desktop apps. macOS: System Settings → Privacy & Security → Microphone.',
    calls: ['start', 'getUserMedia', 'cancel'],
  },
  { name: 'no microphone', setup: { mic: [{ name: 'NotFoundError' }] }, error: 'No microphone was found.', calls: ['start', 'getUserMedia', 'cancel'] },
  { name: 'microphone in use', setup: { mic: [{ name: 'NotReadableError' }] }, error: 'The microphone is in use by another application.', calls: ['start', 'getUserMedia', 'cancel'] },
  { name: 'another microphone failure', setup: { mic: [{ message: 'the device went away' }] }, error: 'Microphone unavailable: the device went away', calls: ['start', 'getUserMedia', 'cancel'] },
  { name: 'the bridge refuses the start', setup: { start: { ok: false, message: 'The speech worker is busy.' } }, error: 'The speech worker is busy.', calls: ['start'] },
  { name: 'the bridge throws on start', setup: { start: { reject: 'the bridge is gone' } }, error: 'Could not start dictation: the bridge is gone', calls: ['start'] },
  {
    name: 'an error event with the model path',
    after: ['error', { code: 'MODEL_LOAD', message: 'The model failed to load.', modelPath: 'D:\\stt\\kroko' }],
    error: 'The model failed to load. (expected: D:\\stt\\kroko)',
    calls: ['start', 'getUserMedia'],
  },
  {
    name: 'the speech worker exits',
    after: ['state', { state: 'idle', code: 'WORKER_EXIT' }],
    error: 'The speech worker stopped unexpectedly. Try again.',
    calls: ['start', 'getUserMedia'],
  },
]

test('a failed hold shows why in the mic status, and a new hold may start again', async (t) => {
  const page = await openDraft(t)
  for (const failure of FAILURES) {
    await forget(page)
    await page.evaluate((setup) => Object.assign(window.stt, { start: { ok: true }, ...setup }), failure.setup ?? {})
    await hold(page)
    if (failure.after) {
      await opened(page)
      await emit(page, ...failure.after)
    }
    await phase(page, 'error')
    await page.mouse.up()
    const tip = await mic(page).getAttribute('aria-describedby')
    assert.equal(await page.locator(`#${tip}`).textContent(), `Dictation error\n${failure.error}`, failure.name)
    assert.equal(await mic(page).getAttribute('aria-label'), 'Retry dictation', failure.name)
    assert.deepEqual(await calls(page), failure.calls, `${failure.name}: the bridge calls`)
  }
})

test('a held mic over a fake stream sends 100 ms chunks of the started session', async (t) => {
  const page = await openDraft(t)
  await page.evaluate(() => window.stt.mic.push('tone'))
  await hold(page)
  await page.waitForFunction(() => window.stt.audio.length >= 3)
  await page.mouse.up()
  await phase(page, 'finalizing')
  const audio = await stt(page, () => [...window.stt.audio])
  assert.deepEqual(new Set(audio), new Set(['1600']), 'every chunk is 1600 samples at 16 kHz, for this session')
  assert.deepEqual(await calls(page), ['start', 'getUserMedia', 'stop'])
})

// Settings → Dictation, opened from the top bar as a user does.
const dialog = (page) => page.locator('.settings-modal')
const panel = (page) => page.locator('.settings-content .dictation-panel')
const note = (page) => panel(page).locator('.dictation-panel-note')

/** Make the bridge answer `answers` (`status`, `download`, …), then open the panel. */
async function openDictation(page, answers) {
  await page.evaluate((more) => Object.assign(window.stt, more), answers)
  await page.locator('.topbar-settings').click()
  await dialog(page).waitFor()
  await page.locator('.settings-nav-item', { hasText: 'Dictation' }).click()
}

const panelIs = (page, className) =>
  page.waitForFunction((name) => document.querySelector('.settings-content .dictation-panel')?.className === name, className)

/**
 * One row per button of the setup. `answers` are the bridge's answers when the
 * panel opens; `next` replaces them before the click. `before` and `after` are
 * the panel's class and note (null: not read); `model` the bridge calls the
 * click caused.
 */
const MISSING_AT = 'No model at D:\\models\\kroko-en. Set SKEIN_STT_MODEL or place the model there, then check again.'
const INTERRUPTED = 'The model download was interrupted by a network error.'
const SETUPS = [
  {
    name: 'the status read fails with an Error: retry reads it again',
    answers: { status: { reject: 'The status read failed.' } },
    next: { status: 'ready' },
    before: ['dictation-panel', 'The status read failed.'],
    button: 'retry',
    after: ['dictation-panel is-ready', null],
    model: ['modelStatus'],
  },
  {
    name: 'the status read fails with a bare value: retry reads it again',
    answers: { status: { reject: 'bridge offline', plain: true } },
    next: { status: 'ready' },
    before: ['dictation-panel', 'bridge offline'],
    button: 'retry',
    after: ['dictation-panel is-ready', null],
    model: ['modelStatus'],
  },
  {
    name: 'an external model path is missing: check again reads the status',
    answers: { status: 'unmanaged' },
    next: { status: 'ready' },
    before: ['dictation-panel is-warning', MISSING_AT],
    button: 'check again',
    after: ['dictation-panel is-ready', null],
    model: ['modelStatus'],
  },
  {
    name: 'installing: cancel stops the download and reads the status',
    answers: { status: 'installing' },
    next: { status: 'missing' },
    before: ['dictation-panel is-installing', null],
    button: 'cancel',
    after: ['dictation-panel is-missing', null],
    model: ['cancelModelDownload', 'modelStatus'],
  },
  {
    name: 'install failed: retry downloads, and a refused download says why',
    answers: { status: 'error', download: { ok: false, message: 'No space left on the disk.' } },
    before: ['dictation-panel is-error', INTERRUPTED],
    button: 'retry',
    after: ['dictation-panel is-error', 'No space left on the disk.'],
    model: ['downloadModel'],
  },
  {
    name: 'install failed: retry downloads, and a finished download is ready',
    answers: { status: 'error' },
    next: { status: 'ready' },
    before: ['dictation-panel is-error', INTERRUPTED],
    button: 'retry',
    after: ['dictation-panel is-ready', null],
    model: ['downloadModel', 'modelStatus'],
  },
  {
    name: 'not installed: a download that throws shows the failure',
    answers: { status: 'missing', download: { reject: 'The network is down.' } },
    before: ['dictation-panel is-missing', null],
    button: 'download',
    after: ['dictation-panel is-error', 'The network is down.'],
    model: ['downloadModel'],
  },
]

for (const setup of SETUPS) {
  test(`Settings → Dictation, ${setup.name}`, async (t) => {
    const page = await openDraft(t)
    await openDictation(page, setup.answers)
    await panelIs(page, setup.before[0])
    if (setup.before[1] !== null) assert.equal(await note(page).textContent(), setup.before[1])
    await page.evaluate((more) => Object.assign(window.stt, more, { model: [] }), setup.next ?? {})
    await panel(page).getByRole('button', { name: setup.button, exact: true }).click()
    await panelIs(page, setup.after[0])
    if (setup.after[1] !== null) await page.waitForFunction((text) => document.querySelector('.settings-content .dictation-panel-note')?.textContent === text, setup.after[1])
    assert.deepEqual(await stt(page, () => [...window.stt.model]), setup.model, 'the bridge calls of the click')
  })
}

const progress = (phase, percent) => ({ phase, receivedBytes: 0, totalBytes: 71_303_168, percent, bytesPerSecond: null, resumed: false })

test('install progress events move the bar, and a finished install shows the mic in the composer', async (t) => {
  const page = await openDraft(t, 'missing')
  assert.equal(await mic(page).count(), 0, 'no mic without a model')
  await openDictation(page, { status: 'installing' })
  await panelIs(page, 'dictation-panel is-installing')
  const bar = panel(page).getByRole('progressbar', { name: 'Model download' })
  assert.equal(await bar.getAttribute('aria-valuenow'), '44')
  await emit(page, 'model-progress', progress('downloading', 80))
  await page.waitForFunction(() => document.querySelector('.dictation-progress[role="progressbar"]')?.getAttribute('aria-valuenow') === '80')
  assert.equal(await panel(page).locator('.dictation-panel-phase').textContent(), 'downloading the local model · 80%')
  await page.evaluate(() => Object.assign(window.stt, { status: 'ready' }))
  await emit(page, 'model-progress', progress('ready', 100))
  await panelIs(page, 'dictation-panel is-ready')
  await page.keyboard.press('Escape')
  await dialog(page).waitFor({ state: 'detached' })
  await openCard(page)
  await mic(page).waitFor()
  assert.equal(await mic(page).getAttribute('aria-label'), 'Hold to dictate')
})
