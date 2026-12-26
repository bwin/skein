// The URL, sender and navigation guards of the desktop shell, loaded without
// Electron: a window and an IPC event are plain objects with the fields the
// guards read.
import assert from 'node:assert/strict'
import test from 'node:test'
import { guardNavigation, isAllowedUrl, isTrustedSender } from './guards.mjs'

const ORIGIN = 'http://127.0.0.1:4173'

function fakeWindow({ destroyed = false, url = `${ORIGIN}/` } = {}) {
  const webContents = { getURL: () => url }
  return { webContents, isDestroyed: () => destroyed }
}

function navigationEvent() {
  const event = { prevented: 0, preventDefault: () => { event.prevented += 1 } }
  return event
}

test('isAllowedUrl accepts a URL on the allowed origin', () => {
  assert.equal(isAllowedUrl(`${ORIGIN}/?session=abc`, ORIGIN), true)
  assert.equal(isAllowedUrl(`${ORIGIN}`, ORIGIN), true)
})

test('isAllowedUrl rejects another origin, port or scheme', () => {
  assert.equal(isAllowedUrl('https://example.com/', ORIGIN), false)
  assert.equal(isAllowedUrl('http://127.0.0.1:4174/', ORIGIN), false)
  assert.equal(isAllowedUrl('https://127.0.0.1:4173/', ORIGIN), false)
  assert.equal(isAllowedUrl('http://localhost:4173/', ORIGIN), false)
})

test('isAllowedUrl rejects a malformed URL without throwing', () => {
  assert.equal(isAllowedUrl('not a url', ORIGIN), false)
  assert.equal(isAllowedUrl('', ORIGIN), false)
  assert.equal(isAllowedUrl(undefined, ORIGIN), false)
})

test('isAllowedUrl rejects every URL while no origin is set', () => {
  assert.equal(isAllowedUrl(`${ORIGIN}/`, null), false)
  assert.equal(isAllowedUrl(`${ORIGIN}/`, ''), false)
})

test('isTrustedSender accepts the main window on the allowed origin', () => {
  const window = fakeWindow()
  const frame = { sender: window.webContents, senderFrame: { url: `${ORIGIN}/x` } }
  assert.equal(isTrustedSender(frame, window, ORIGIN), true)
  const noFrame = { sender: window.webContents, senderFrame: null }
  assert.equal(isTrustedSender(noFrame, window, ORIGIN), true)
})

test('isTrustedSender rejects another sender, a closed window and a foreign frame', () => {
  const window = fakeWindow()
  const other = fakeWindow().webContents
  assert.equal(isTrustedSender({ sender: other, senderFrame: { url: `${ORIGIN}/` } }, window, ORIGIN), false)
  assert.equal(isTrustedSender({ sender: window.webContents }, null, ORIGIN), false)
  const closed = fakeWindow({ destroyed: true })
  assert.equal(isTrustedSender({ sender: closed.webContents }, closed, ORIGIN), false)
  const foreign = { sender: window.webContents, senderFrame: { url: 'https://example.com/' } }
  assert.equal(isTrustedSender(foreign, window, ORIGIN), false)
})

test('isTrustedSender falls back to the page URL and rejects it when no origin is set', () => {
  const foreignPage = fakeWindow({ url: 'https://example.com/' })
  assert.equal(isTrustedSender({ sender: foreignPage.webContents }, foreignPage, ORIGIN), false)
  const window = fakeWindow()
  assert.equal(isTrustedSender({ sender: window.webContents }, window, null), false)
})

test('guardNavigation lets a navigation on the allowed origin through', () => {
  const event = navigationEvent()
  const opened = []
  guardNavigation(event, `${ORIGIN}/?session=abc`, ORIGIN, (url) => opened.push(url))
  assert.equal(event.prevented, 0)
  assert.deepEqual(opened, [])
})

test('guardNavigation blocks another origin and hands it to the external opener', () => {
  const event = navigationEvent()
  const opened = []
  guardNavigation(event, 'https://example.com/docs', ORIGIN, (url) => opened.push(url))
  assert.equal(event.prevented, 1)
  assert.deepEqual(opened, ['https://example.com/docs'])
})

test('guardNavigation blocks a malformed URL and every URL while no origin is set', () => {
  const malformed = navigationEvent()
  const opened = []
  guardNavigation(malformed, 'not a url', ORIGIN, (url) => opened.push(url))
  assert.equal(malformed.prevented, 1)
  const unset = navigationEvent()
  guardNavigation(unset, `${ORIGIN}/`, null, (url) => opened.push(url))
  assert.equal(unset.prevented, 1)
  assert.deepEqual(opened, ['not a url', `${ORIGIN}/`])
})
