#!/usr/bin/env node
/*
  Build the report index.

    node reports/build-index.mjs          write reports/index.html
    node reports/build-index.mjs --check  fail if index.html is stale

  Every report is a top-level or nested .html/.md file under reports/.
  Order is the last commit date DESC (most recently committed first), with
  ties broken by file name. A report that is untracked, has uncommitted
  changes, or cannot be read from git uses its file mtime instead; the builder
  lists those files so you can commit them and rebuild.

  Add a metadata comment near the top of a report:

    <!-- report: {"title":"...","blurb":"...","tags":["..."]} -->

  If the comment is missing, the builder falls back to <title> / the first
  Markdown heading and the first paragraph.
*/
import { execFileSync } from 'node:child_process'
import {
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const REPORTS_DIR = dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = dirname(REPORTS_DIR)
export const INDEX_PATH = join(REPORTS_DIR, 'index.html')
const SKIP = new Set(['index.html', 'README.md'])

function git(args) {
  return execFileSync('git', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()
}

// The report date is the committer time of the last commit that touched the
// file. Uncommitted or untracked files, and any case where git cannot answer,
// fall back to the file mtime.
function reportDate(repoPath, mtime) {
  const fallback = { date: mtime, source: 'mtime' }
  try {
    if (git(['status', '--porcelain', '--', repoPath])) return fallback
    const committed = git(['log', '-1', '--format=%ct', '--', repoPath])
    if (!committed) return fallback
    const seconds = Number(committed)
    if (!Number.isFinite(seconds)) return fallback
    return { date: new Date(seconds * 1000), source: 'git' }
  } catch {
    return fallback
  }
}

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue
      walk(join(dir, entry.name), out)
      continue
    }
    if (!entry.isFile()) continue
    if (!/\.(?:html|md)$/i.test(entry.name)) continue
    if (entry.name === 'index.html') continue
    if (entry.name === 'README.md' && dir === REPORTS_DIR) continue
    out.push(join(dir, entry.name))
  }
  return out
}

function decodeEntities(value) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function firstParagraph(text) {
  const lines = text.split(/\r?\n/)
  let heading = false
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue
    if (line.startsWith('#')) {
      heading = true
      continue
    }
    if (!heading) continue
    if (
      line.startsWith('<!--') ||
      line.startsWith('**') ||
      line.startsWith('---') ||
      line.startsWith('|') ||
      line.startsWith('<') ||
      line.startsWith('![') ||
      line.startsWith('```')
    ) {
      continue
    }
    return line
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`]/g, '')
      .trim()
  }
  return ''
}

function parseMetadata(text, file) {
  const match = /<!--\s*report:\s*([\s\S]*?)-->/i.exec(text)
  if (match) {
    try {
      const data = JSON.parse(match[1].trim())
      if (data && typeof data === 'object') return data
    } catch {
      // Fall through to the file's own title/blurb.
    }
  }
  return null
}

function fallbackTitle(text, file) {
  const htmlTitle = /<title>([\s\S]*?)<\/title>/i.exec(text)
  if (htmlTitle) {
    return decodeEntities(htmlTitle[1].replace(/\s+/g, ' ').trim())
      .replace(/^Skein\s*[-–—/]\s*/i, '')
  }
  const heading = /^#\s+(.+)$/m.exec(text)
  if (heading) return heading[1].trim()
  return file
}

function describe(file) {
  const abs = join(REPORTS_DIR, file)
  const stat = statSync(abs)
  const text = readFileSync(abs, 'utf8')
  const meta = parseMetadata(text, file)
  const rel = relative(REPORTS_DIR, abs).split(sep).join('/')
  const repoPath = relative(REPO_ROOT, abs).split(sep).join('/')
  const { date, source } = reportDate(repoPath, stat.mtime)
  const ext = rel.toLowerCase().endsWith('.md') ? 'md' : 'html'
  const title = String(meta?.title || fallbackTitle(text, rel)).trim()
  let blurb = String(meta?.blurb || '').trim()
  if (!blurb && ext === 'md') blurb = firstParagraph(text)
  if (!blurb) blurb = 'No summary supplied.'
  const tags = Array.isArray(meta?.tags)
    ? meta.tags.filter((tag) => typeof tag === 'string' && tag.trim())
    : []
  return {
    file: rel,
    ext,
    title,
    blurb,
    tags,
    bytes: stat.size,
    date,
    dateSource: source,
    sort: date.getTime(),
  }
}

export function collectReports() {
  return walk(REPORTS_DIR)
    .map((abs) => describe(relative(REPORTS_DIR, abs).split(sep).join('/')))
    .sort((a, b) => b.sort - a.sort || (a.file < b.file ? -1 : a.file > b.file ? 1 : 0))
}

// Lines naming reports whose date came from file mtime. Empty when every
// report is dated from git.
export function mtimeFallbackLines(entries) {
  const files = entries.filter((entry) => entry.dateSource === 'mtime').map((entry) => entry.file)
  if (!files.length) return []
  return [
    `NOTE ${files.length} report(s) use file time (uncommitted, untracked or no git history):`,
    ...files.map((file) => `  ${file}`),
    '  commit the report, then regenerate the index: node reports/build-index.mjs',
  ]
}

function pad(value) {
  return String(value).padStart(2, '0')
}

function stamp(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

function sizeText(bytes) {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`
}

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function searchText(entry) {
  return [entry.title, entry.blurb, entry.file, ...entry.tags].join(' ').toLowerCase()
}

function card(entry, index) {
  const kind = entry.ext === 'html' ? 'HTML' : 'Markdown'
  const tags = entry.tags.length
    ? `<div class="tags">${entry.tags.map((tag) => `<span>${esc(tag)}</span>`).join('')}</div>`
    : ''
  return `<a class="card" href="${esc(encodeURI(entry.file))}" data-type="${entry.ext}" data-search="${esc(
    searchText(entry),
  )}">
  <div class="card-top">
    <span class="kind is-${entry.ext}">${kind}</span>
    <span class="date">${stamp(entry.date)}</span>${index === 0 ? '\n    <span class="latest">latest</span>' : ''}
  </div>
  <h2>${esc(entry.title)}</h2>
  <p>${esc(entry.blurb)}</p>
  ${tags}
  <div class="card-foot">
    <code>${esc(entry.file)}</code>
    <span>${sizeText(entry.bytes)}</span>
    <span class="open">open <i aria-hidden="true">→</i></span>
  </div>
</a>`
}

export function renderIndex(entries) {
  const latest = entries.length ? stamp(entries[0].date) : '—'
  const cards = entries.map(card).join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="description" content="Skein reports: research, discovery and verification notes, most recently updated first.">
<title>Skein / reports</title>
<link rel="icon" href="data:,">
<style>
  :root {
    --bg: #080b0f;
    --panel: #0c1117;
    --panel-2: #101720;
    --line: #1d2833;
    --line-2: #2a3744;
    --text: #eaf2fb;
    --text-2: #c4d1df;
    --muted: #8c9bac;
    --faint: #627182;
    --accent: #73b7ff;
    --teal: #6fd8c2;
    --amber: #e5a84b;
    --mono: "Berkeley Mono", "Iosevka", ui-monospace, "Cascadia Mono", "SFMono-Regular",
      Consolas, "Liberation Mono", monospace;
    --sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica,
      Arial, sans-serif;
  }
  * { box-sizing: border-box; scrollbar-width: thin; scrollbar-color: #2b3745 transparent; }
  html, body { min-height: 100%; }
  body {
    margin: 0;
    background:
      radial-gradient(1100px 380px at 50% -140px, rgba(115,183,255,.065), transparent 62%),
      var(--bg);
    color: var(--text);
    font-family: var(--sans);
    font-size: 13px;
    -webkit-font-smoothing: antialiased;
  }
  a { color: inherit; text-decoration: none; }
  ::selection { background: #274763; }

  .page {
    width: min(1240px, 100%);
    margin: 0 auto;
    padding: 36px 34px 44px;
  }

  .head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 290px;
    gap: 32px;
    align-items: end;
    padding-bottom: 24px;
    border-bottom: 1px solid var(--line);
  }
  .kicker {
    font-family: var(--mono);
    font-size: 9px;
    letter-spacing: .18em;
    text-transform: uppercase;
    color: var(--faint);
  }
  h1 {
    margin: 9px 0 0;
    font-size: clamp(34px, 4.4vw, 54px);
    line-height: .96;
    letter-spacing: -.045em;
    font-weight: 560;
    color: #f4f9fe;
  }
  h1 span { color: var(--accent); }
  .intro {
    max-width: 64ch;
    margin: 13px 0 0;
    color: var(--muted);
    font-size: 12.5px;
    line-height: 1.65;
  }
  .head-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    margin-top: 16px;
    font-family: var(--mono);
    font-size: 8.5px;
    letter-spacing: .05em;
    color: var(--faint);
  }
  .head-meta b { color: var(--text-2); font-weight: 500; }
  .head-meta .sep { color: #33414f; }
  .head-meta .dot {
    width: 5px; height: 5px; border-radius: 50%;
    background: var(--teal);
    box-shadow: 0 0 7px rgba(111,216,194,.4);
    align-self: center;
  }

  .legend {
    border: 1px solid var(--line);
    background: linear-gradient(180deg, #0d1218, #090e13);
    padding: 11px 12px 12px;
  }
  .legend-title {
    display: flex; justify-content: space-between; gap: 12px;
    font-family: var(--mono);
    font-size: 8px;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: var(--faint);
    padding-bottom: 8px;
    border-bottom: 1px solid #16202a;
  }
  .legend-row {
    display: flex; align-items: center; gap: 8px;
    padding-top: 7px;
    font-family: var(--mono);
    font-size: 8.5px;
    color: #7f90a2;
  }
  .legend-row + .legend-row { padding-top: 5px; }
  .legend-swatch {
    width: 14px; height: 8px; border: 1px solid var(--line-2);
    background: #0b1117;
  }
  .legend-swatch.is-html { border-color: #315b8c; background: #10243a; }
  .legend-swatch.is-md { border-color: #4a3f29; background: #1b1710; }
  .legend-note {
    margin: 9px 0 0;
    padding-top: 8px;
    border-top: 1px solid #16202a;
    font-family: var(--mono);
    font-size: 8px;
    line-height: 1.5;
    color: #526373;
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 14px 0 16px;
  }
  .search {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 10px;
    border: 1px solid var(--line);
    background: #0a0f14;
  }
  .search:focus-within { border-color: #315b8c; }
  .search-label {
    font-family: var(--mono);
    font-size: 8px;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: var(--faint);
  }
  .search input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: none;
    background: transparent;
    color: var(--text);
    font-family: var(--mono);
    font-size: 10px;
  }
  .search input::placeholder { color: #526373; }
  .search kbd {
    font-family: var(--mono);
    font-size: 7.5px;
    color: #526373;
    border: 1px solid #22303c;
    padding: 0 4px;
    line-height: 15px;
  }
  .filter { display: inline-flex; border: 1px solid var(--line); background: #0a0f14; }
  .filter button {
    height: 30px;
    padding: 0 9px;
    border: 0;
    border-right: 1px solid #1a2430;
    background: transparent;
    color: #718193;
    font-family: var(--mono);
    font-size: 8px;
    letter-spacing: .08em;
    text-transform: uppercase;
    cursor: pointer;
  }
  .filter button:last-child { border-right: 0; }
  .filter button:hover { background: #101923; color: var(--text-2); }
  .filter button[aria-pressed="true"] {
    background: #142231;
    color: #cfe7ff;
    box-shadow: inset 0 -1px 0 rgba(115,183,255,.55);
  }
  .filter button:focus-visible { outline: 1px solid var(--accent); outline-offset: -1px; }

  .grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .card {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    padding: 14px 15px 13px;
    border: 1px solid var(--line);
    background:
      linear-gradient(180deg, rgba(234,244,255,.018), transparent 34%),
      var(--panel);
    transition: border-color .12s ease, background-color .12s ease, box-shadow .12s ease;
  }
  .card:hover {
    border-color: #334454;
    background-color: #0e151c;
    box-shadow: 0 12px 30px rgba(0,0,0,.28);
  }
  .card[hidden] { display: none; }
  .card:focus-visible {
    outline: 1px solid rgba(115,183,255,.7);
    outline-offset: 2px;
  }
  .card[data-type="html"] { border-left: 2px solid #315b8c; }
  .card[data-type="md"] { border-left: 2px solid #5a4a2c; }
  .card-top {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .kind {
    flex: none;
    padding: 1px 5px;
    border: 1px solid var(--line-2);
    background: #0b1117;
    font-family: var(--mono);
    font-size: 7.5px;
    letter-spacing: .09em;
    text-transform: uppercase;
    color: var(--muted);
  }
  .kind.is-html { border-color: #315b8c; color: #9dc9f7; background: #0d1a28; }
  .kind.is-md { border-color: #5a4a2c; color: #d8b77a; background: #17130d; }
  .date {
    font-family: var(--mono);
    font-size: 8px;
    color: #5d6f82;
    white-space: nowrap;
  }
  .latest {
    margin-left: auto;
    padding: 1px 5px;
    border: 1px solid rgba(111,216,194,.34);
    background: rgba(111,216,194,.08);
    font-family: var(--mono);
    font-size: 7px;
    letter-spacing: .1em;
    text-transform: uppercase;
    color: var(--teal);
  }
  .card h2 {
    margin: 12px 0 0;
    font-size: 16.5px;
    line-height: 1.22;
    letter-spacing: -.012em;
    font-weight: 520;
    color: #eef5fc;
  }
  .card p {
    flex: 1;
    margin: 7px 0 0;
    max-width: 60ch;
    color: #93a4b6;
    font-size: 11px;
    line-height: 1.58;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    margin-top: 11px;
  }
  .tags span {
    padding: 1px 5px;
    border: 1px solid #22303c;
    background: #0a0f14;
    font-family: var(--mono);
    font-size: 7px;
    letter-spacing: .04em;
    color: #718193;
    white-space: nowrap;
  }
  .card-foot {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 13px;
    padding-top: 8px;
    border-top: 1px solid #17212b;
    min-width: 0;
    font-family: var(--mono);
    font-size: 7.5px;
    color: #526373;
  }
  .card-foot code {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #718193;
    background: transparent;
    padding: 0;
    font-size: 7.5px;
  }
  .card-foot .open {
    margin-left: auto;
    flex: none;
    color: #8fbde9;
    letter-spacing: .04em;
  }
  .card-foot .open i { font-style: normal; }

  .empty {
    display: none;
    padding: 42px 20px;
    border: 1px solid var(--line);
    background: #090e13;
    text-align: center;
  }
  .empty.is-on { display: block; }
  .empty h2 { margin: 0; font-size: 18px; font-weight: 500; color: var(--text); }
  .empty p { margin: 7px 0 0; color: var(--muted); font-size: 11px; }
  .empty button {
    margin-top: 14px;
    height: 27px;
    padding: 0 10px;
    border: 1px solid var(--line-2);
    background: #0c1319;
    color: var(--text-2);
    font-family: var(--mono);
    font-size: 8px;
    letter-spacing: .06em;
    text-transform: uppercase;
    cursor: pointer;
  }
  .empty button:hover { border-color: #3d5063; }

  .notes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 1px;
    margin-top: 24px;
    border: 1px solid var(--line);
    background: var(--line);
  }
  .note { padding: 13px 14px 14px; background: #090e13; }
  .note h2 {
    margin: 0;
    font-family: var(--mono);
    font-size: 8px;
    letter-spacing: .14em;
    text-transform: uppercase;
    color: #718193;
    font-weight: 500;
  }
  .note p {
    margin: 6px 0 0;
    color: #7f90a2;
    font-size: 10px;
    line-height: 1.6;
  }
  .note code {
    font-family: var(--mono);
    font-size: .94em;
    color: #b9c7d5;
    background: #111a22;
    padding: 1px 4px;
    border-radius: 2px;
  }

  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-top: 22px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    font-family: var(--mono);
    font-size: 8px;
    color: #4e6072;
  }
  .foot b { color: #718193; font-weight: 400; }

  @media (max-width: 980px) {
    .head { grid-template-columns: 1fr; gap: 20px; align-items: start; }
    .legend { max-width: 420px; }
  }
  @media (max-width: 900px) {
    .grid { grid-template-columns: 1fr; }
  }
  @media (max-width: 720px) {
    .page { padding: 24px 16px 32px; }
    .tools { flex-wrap: wrap; }
    .search { flex-basis: 100%; }
    .notes { grid-template-columns: 1fr; }
    .foot { flex-direction: column; align-items: flex-start; gap: 6px; }
  }
</style>
</head>
<body>
<main class="page">
  <header class="head">
    <div>
      <div class="kicker">Skein / reports</div>
      <h1>Reports<span>.</span></h1>
      <p class="intro">
        Research, discovery and verification notes, kept in the repo instead of a temp folder.
        Newest first by last commit date; uncommitted reports use file time. HTML reports are self-contained; Markdown reports open
        as source.
      </p>
      <div class="head-meta">
        <span class="dot" aria-hidden="true"></span>
        <span><b>${entries.length}</b> report${entries.length === 1 ? '' : 's'}</span>
        <span class="sep">·</span>
        <span>latest update <b>${esc(latest)}</b></span>
        <span class="sep">·</span>
        <span>order = last commit DESC</span>
      </div>
    </div>
    <aside class="legend" aria-label="Report types">
      <div class="legend-title"><span>legend</span><span>source</span></div>
      <div class="legend-row"><span class="legend-swatch is-html" aria-hidden="true"></span><span>HTML report · self-contained</span></div>
      <div class="legend-row"><span class="legend-swatch is-md" aria-hidden="true"></span><span>Markdown report · source</span></div>
      <p class="legend-note">Reports live in <code>reports/</code>. Regenerate with <code>node reports/build-index.mjs</code>; verify with <code>node reports/check-index.mjs</code>.</p>
    </aside>
  </header>

  <section class="tools" aria-label="Filter reports">
    <label class="search" for="q">
      <span class="search-label">search</span>
      <input id="q" type="search" placeholder="title, tag or file" autocomplete="off" spellcheck="false">
      <kbd>/</kbd>
    </label>
    <div class="filter" role="group" aria-label="Report type">
      <button type="button" data-filter="all" aria-pressed="true">all</button>
      <button type="button" data-filter="html" aria-pressed="false">html</button>
      <button type="button" data-filter="md" aria-pressed="false">md</button>
    </div>
  </section>

  <section class="grid" id="grid" aria-label="Reports">
${cards}
  </section>

  <section class="empty" id="empty" aria-live="polite">
    <h2>No reports match.</h2>
    <p>Try a different word, or show every report again.</p>
    <button type="button" id="clear">Clear filters</button>
  </section>

  <section class="notes" aria-label="Report conventions">
    <article class="note">
      <h2>Keep the order honest</h2>
      <p>
        The index is sorted by each report’s last commit date, most recent first. A report with
        uncommitted edits shows its file time until you commit it. Commit the report, then rerun
        the builder; the order and timestamps update without hand-editing the page.
      </p>
    </article>
    <article class="note">
      <h2>Add a report</h2>
      <p>
        Drop the file in <code>reports/</code> with a
        <code>&lt;!-- report: {"title":"…","blurb":"…","tags":["…"]} --&gt;</code>
        comment, then run the builder. No network, no temp files.
      </p>
    </article>
  </section>

  <footer class="foot">
    <span><b>${entries.length}</b> reports · generated from <b>reports/</b> · newest first</span>
    <span>node reports/build-index.mjs · node reports/check-index.mjs</span>
  </footer>
</main>

<script>
(() => {
  'use strict'
  const input = document.getElementById('q')
  const cards = [...document.querySelectorAll('.card')]
  const buttons = [...document.querySelectorAll('button[data-filter]')]
  const empty = document.getElementById('empty')
  const clear = document.getElementById('clear')
  let type = 'all'

  function apply() {
    const query = input.value.trim().toLowerCase()
    let visible = 0
    cards.forEach((card) => {
      const matchText = !query || card.dataset.search.includes(query)
      const matchType = type === 'all' || card.dataset.type === type
      const show = matchText && matchType
      card.hidden = !show
      if (show) visible += 1
    })
    empty.classList.toggle('is-on', visible === 0)
  }

  buttons.forEach((button) => {
    button.addEventListener('click', () => {
      type = button.dataset.filter
      buttons.forEach((item) => item.setAttribute('aria-pressed', String(item === button)))
      apply()
    })
  })

  input.addEventListener('input', apply)
  clear.addEventListener('click', () => {
    input.value = ''
    type = 'all'
    buttons.forEach((item) => item.setAttribute('aria-pressed', String(item.dataset.filter === 'all')))
    apply()
    input.focus()
  })

  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return
    if (document.activeElement === input) return
    event.preventDefault()
    input.focus()
  })
})()
</script>
</body>
</html>
`
}

function formatTable(entries) {
  return entries
    .map(
      (entry, index) =>
        `${String(index + 1).padStart(2, '0')}  ${stamp(entry.date)}  ${entry.ext.toUpperCase().padEnd(8)}  ${entry.title}`,
    )
    .join('\n')
}

export function main() {
  const check = process.argv.includes('--check')
  const entries = collectReports()
  const html = renderIndex(entries)

  if (check) {
    for (const line of mtimeFallbackLines(entries)) console.log(line)
    let current = ''
    try {
      current = readFileSync(INDEX_PATH, 'utf8')
    } catch {
      console.error('FAIL reports/index.html is missing.')
      console.error('  run: node reports/build-index.mjs')
      process.exit(1)
    }
    if (current !== html) {
      console.error('FAIL reports/index.html is stale.')
      console.error('  run: node reports/build-index.mjs')
      process.exit(1)
    }
    console.log(`OK ${entries.length} reports: index is current.`)
    return
  }

  writeFileSync(INDEX_PATH, html, 'utf8')
  console.log(`OK ${entries.length} reports: wrote reports/index.html`)
  console.log(formatTable(entries))
}

const invoked = process.argv[1]
  ? pathToFileURL(process.argv[1]).href === import.meta.url
  : false

if (invoked) main()
