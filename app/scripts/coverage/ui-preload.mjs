// Preload of `npm run coverage:ui` (NODE_OPTIONS=--import <this file>). It wraps
// Playwright's chromium.launch so that every page a test opens records
// Chromium's JS coverage, and writes it out when the page, its context or the
// browser closes, and before page.goto, reload, goBack and goForward leave a
// document (one file per page load). A failure to start or read the coverage
// of an open page is written as a record of its own. It changes no test file.
//
// It acts only in a test process: one that `node --test` started for a test
// file (NODE_TEST_CONTEXT is set) while COVERAGE_UI_OUT names the output folder.
// There it removes itself from NODE_OPTIONS and removes COVERAGE_UI_OUT, so the
// processes a test starts (stub CLI, fixture server child) do not load it, and
// would do nothing if they did. In the `node --test` runner it does nothing and
// leaves the environment alone, so that the test processes get it.
import { createRequire } from 'node:module'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SELF = fileURLToPath(import.meta.url)
const APP = path.resolve(path.dirname(SELF), '..', '..')
const OUT = process.env.COVERAGE_UI_OUT
/** Prefix of this process's raw files: Windows reuses pids, the random part does not repeat. */
const PREFIX = `${process.pid}-${crypto.randomBytes(6).toString('hex')}`
let sequence = 0

function forgetSelf() {
  delete process.env.COVERAGE_UI_OUT
  const options = (process.env.NODE_OPTIONS ?? '').split(/\s+/).filter((word) => word && !word.includes('ui-preload.mjs'))
  if (options.length > 0) process.env.NODE_OPTIONS = options.join(' ')
  else delete process.env.NODE_OPTIONS
}

/** One raw file, tagged with the app-relative posix path of the test file. */
function write(record) {
  const test = path.relative(APP, process.argv[1] ?? '').split(path.sep).join('/')
  fs.writeFileSync(path.join(OUT, `${PREFIX}-${sequence++}.json`), JSON.stringify({ test, ...record }))
}

/**
 * Record that coverage could not be started or read for an open page. A page
 * that is already closed (by the test, its context or the browser) stays silent.
 */
function failed(page, step, error) {
  if (page.isClosed()) return
  try {
    write({ failure: { step, message: String(error?.message ?? error).split('\n')[0] } })
  } catch {
    // the record itself cannot be written; never fail the test for it
  }
}

/** Store each module source once, by hash, and write the entries of one page load. */
function save(entries) {
  const out = []
  for (const entry of entries) {
    let pathname
    try {
      pathname = new URL(entry.url).pathname
    } catch {
      continue
    }
    if (!pathname.startsWith('/src/') || !entry.source) continue
    const hash = crypto.createHash('sha1').update(entry.source).digest('hex').slice(0, 16)
    const file = path.join(OUT, 'src', `${hash}.js`)
    if (!fs.existsSync(file)) fs.writeFileSync(file, entry.source)
    out.push({ path: pathname, hash, functions: entry.functions })
  }
  write({ entries: out })
}

/**
 * Page methods that end the page's document, and whether coverage starts again
 * afterwards. Chromium reports only the scripts of the document loaded when the
 * coverage is read, so each of them reads it first.
 */
const LEAVES = { close: false, goto: true, reload: true, goBack: true, goForward: true }

function wrapBrowser(browser) {
  const pages = new Set()
  const start = async (page, step = 'start') => {
    try {
      await page.coverage.startJSCoverage({ resetOnNavigation: false })
      pages.add(page)
    } catch (error) {
      failed(page, step, error)
    }
  }
  /** Read and save the page's coverage so far; with `again`, start it once more. */
  const dump = async (page, again = false) => {
    // a page read already (a second close) or never started has nothing to read
    if (!pages.delete(page)) return
    try {
      save(await page.coverage.stopJSCoverage())
    } catch (error) {
      failed(page, 'read', error)
    }
    if (again) await start(page, 'restart')
  }
  // browser.newPage goes through the wrapped context.newPage: track a page once
  const track = async (page) => {
    if (page.coverageWrapped) return page
    page.coverageWrapped = true
    await start(page)
    for (const [name, again] of Object.entries(LEAVES)) {
      const leave = page[name].bind(page)
      page[name] = async (...args) => {
        // a page still on about:blank has nothing to save
        if (!again || page.url() !== 'about:blank') await dump(page, again)
        return leave(...args)
      }
    }
    return page
  }
  const wrapContext = (context) => {
    if (context.coverageWrapped) return context
    context.coverageWrapped = true
    const newPage = context.newPage.bind(context)
    context.newPage = async (...args) => track(await newPage(...args))
    const close = context.close.bind(context)
    context.close = async (...args) => {
      for (const page of context.pages()) await dump(page)
      return close(...args)
    }
    return context
  }
  const newContext = browser.newContext.bind(browser)
  browser.newContext = async (...args) => wrapContext(await newContext(...args))
  const newPage = browser.newPage.bind(browser)
  browser.newPage = async (...args) => {
    const page = await newPage(...args)
    wrapContext(page.context())
    return track(page)
  }
  const close = browser.close.bind(browser)
  browser.close = async (...args) => {
    for (const page of [...pages]) await dump(page)
    return close(...args)
  }
  return browser
}

if (process.env.NODE_TEST_CONTEXT && OUT) {
  forgetSelf()
  fs.mkdirSync(path.join(OUT, 'src'), { recursive: true })
  const { chromium } = createRequire(path.join(APP, 'package.json'))('playwright')
  const launch = chromium.launch.bind(chromium)
  chromium.launch = async (...args) => wrapBrowser(await launch(...args))
}
