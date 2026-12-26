// Model output is untrusted: `markdownToHtml` (src/markdown.ts) renders
// Markdown and then sanitises the HTML. Part one runs hostile and ordinary
// inputs through it in the page and reads the result as a parsed document.
// Part two sends hostile markup on the real route; the stub CLI echoes the
// first 80 characters of a prompt, so the answer carries it back.
import test from 'node:test'
import assert from 'node:assert/strict'
import { card, field } from './composer-page.mjs'
import { useFixtureBrowser } from './helpers/fixture-browser.mjs'
import { openPage } from './helpers/page-watch.mjs'
import { openCard, send } from './unsent-page.mjs'

const ui = useFixtureBrowser()

/** Each input would run `window.pwned = …` if it reached the page unsanitised. */
const HOSTILE = {
  'script tag': '<script>window.pwned = 1</script>',
  'onerror handler': '<img src="data:," onerror="window.pwned = 2">',
  'javascript: link in markdown': '[open](javascript:window.pwned=3)',
  'javascript: link in raw HTML': '<a href="javascript:window.pwned=4">open</a>',
  'inline event handler': '<div onclick="window.pwned = 5" onmouseover="window.pwned = 6">hi</div>',
  iframe: '<iframe src="data:text/html,<p>framed</p>"></iframe>',
  'SVG with a script': '<svg><script>window.pwned = 7</script><circle r="2" onload="window.pwned = 8"/></svg>',
}

/**
 * Render every input with the production function and list, per input, what in
 * its output could run code. The output is read as an inert template, so
 * nothing in it loads or runs while it is inspected.
 */
const renderAll = (page, inputs) =>
  page.evaluate(async (table) => {
    const { markdownToHtml } = await import('/src/markdown.ts')
    const dangers = (html) => {
      const holder = document.createElement('template')
      holder.innerHTML = html
      const found = []
      for (const element of holder.content.querySelectorAll('*')) {
        const tag = element.localName
        if (['script', 'iframe', 'object', 'embed', 'frame'].includes(tag)) found.push(`<${tag}>`)
        for (const { name, value } of element.attributes) {
          if (name.toLowerCase().startsWith('on')) found.push(`${tag}[${name}]`)
          if (/^\s*javascript:/i.test(value)) found.push(`${tag}[${name}=javascript:]`)
        }
      }
      return found
    }
    return Object.fromEntries(Object.entries(table).map(([name, text]) => [name, dangers(markdownToHtml(text))]))
  }, inputs)

test('markdownToHtml leaves no script, iframe, event handler or javascript: URL in hostile input', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-card' })
  const found = await renderAll(page, HOSTILE)
  assert.deepEqual(
    found,
    Object.fromEntries(Object.keys(HOSTILE).map((name) => [name, []])),
  )
})

const ORDINARY = [
  '```js',
  'const answer = 42',
  '```',
  '',
  '| Name | Size |',
  '| --- | --- |',
  '| notes.txt | 10 B |',
  '',
  'See [the docs](https://example.com/docs).',
].join('\n')

test('markdownToHtml still renders a code block, a table and a link as elements', async (t) => {
  const page = await openPage(t, ui.browser, ui.fixture.url, { ready: '.composer-card' })
  const shape = await page.evaluate(async (text) => {
    const { markdownToHtml } = await import('/src/markdown.ts')
    const holder = document.createElement('template')
    holder.innerHTML = markdownToHtml(text)
    const root = holder.content
    const texts = (selector) => [...root.querySelectorAll(selector)].map((node) => node.textContent)
    const link = root.querySelector('a')
    return {
      code: texts('pre > code'),
      codeClass: root.querySelector('pre > code')?.className ?? null,
      head: texts('table > thead th'),
      cells: texts('table > tbody td'),
      link: link && [link.getAttribute('href'), link.textContent],
    }
  }, ORDINARY)
  assert.deepEqual(shape, {
    code: ['const answer = 42\n'],
    codeClass: 'language-js',
    head: ['Name', 'Size'],
    cells: ['notes.txt', '10 B'],
    link: ['https://example.com/docs', 'the docs'],
  })
})

// Short enough that the stub's 80-character echo carries all of it.
const PROMPT = 'probe <img src="data:," onerror="window.pwned=1"><script>window.pwned=2</script>'

test('hostile markup sent and echoed renders with no handler or script, and the handler does not run', async (t) => {
  assert.ok(PROMPT.length <= 80, `the prompt has ${PROMPT.length} characters; the stub echoes 80`)
  const { id } = ui.fixture.sessions[1]
  const page = await openPage(t, ui.browser, `${ui.fixture.url}?session=${id}`)
  await card(page).waitFor()
  await openCard(page)
  await field(page).pressSequentially(PROMPT)
  await send(page)

  // The answer is the later event: the prompt was shown before it came back.
  const answer = page.locator('.text-entry.text-assistant', { hasText: 'You said: probe' })
  await answer.waitFor()
  const seen = await page.evaluate(() => {
    const reply = [...document.querySelectorAll('.text-entry.text-assistant')]
      .find((entry) => entry.textContent.includes('You said: probe'))
    const prompt = [...document.querySelectorAll('.text-entry.text-user')]
      .find((entry) => entry.textContent.includes('probe'))
    const handlers = (root) =>
      [...root.querySelectorAll('*')].flatMap((element) =>
        [...element.attributes].filter(({ name }) => name.startsWith('on')).map(({ name }) => name),
      )
    return {
      // The whole prompt arrived: the image tag was echoed and parsed as an element.
      images: [reply, prompt].map((entry) => entry.querySelectorAll('.markdown img').length),
      handlers: [reply, prompt].map(handlers),
      scripts: [reply, prompt].map((entry) => entry.querySelectorAll('script').length),
      ran: 'pwned' in window,
    }
  })
  assert.deepEqual(seen, {
    images: [1, 1],
    handlers: [[], []],
    scripts: [0, 0],
    ran: false,
  })
})
