// The formatters: one output per input, values under 1,000 print plainly.
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadTs } from '../tests/helpers/load-ts.mjs'

const f = await loadTs(new URL('./format.ts', import.meta.url))

test('token counts print plainly under 1,000, then k, then M', () => {
  const cases = [
    [0, '0'],
    [40, '40'],
    [500, '500'],
    [999, '999'],
    [999.6, '1k'],
    [1_000, '1k'],
    [1_500, '1.5k'],
    [9_400, '9.4k'],
    [9_999, '10k'],
    [12_345, '12k'],
    [124_000, '124k'],
    [999_000, '999k'],
    [999_500, '1M'],
    [1_000_000, '1M'],
    [1_200_000, '1.2M'],
    [15_500_000, '15.5M'],
  ]
  for (const [input, expected] of cases) assert.equal(f.formatTokens(input), expected, String(input))
  assert.equal(f.formatTokens(-5), '0')
  assert.equal(f.formatTokens(null), '—')
  assert.equal(f.formatTokens(undefined), '—')
  assert.equal(f.formatTokens(Number.NaN), '—')
})

test('counts group above 999 and print plainly below', () => {
  assert.equal(f.formatCount(0), '0')
  assert.equal(f.formatCount(999), '999')
  // The separator is the locale's; the digits and that there is one are not.
  const grouped = f.formatCount(1_234_567)
  assert.equal(grouped.replace(/\D/g, ''), '1234567', grouped)
  assert.match(grouped, /^1\D+234\D+567$|^12\D+34\D+567$/, 'grouped in threes, or as lakh')
  assert.match(f.formatCount(12_345), /^12\D+345$/)
  assert.equal(f.formatCount(null), '—')
})

test('durations', () => {
  assert.equal(f.formatDuration(null), '—')
  assert.equal(f.formatDuration(0), '0ms')
  assert.equal(f.formatDuration(999), '999ms')
  assert.equal(f.formatDuration(4_700), '4.7s')
  assert.equal(f.formatDuration(59_000), '59.0s')
  assert.equal(f.formatDuration(60_000), '1m 00s')
  assert.equal(f.formatDuration(125_400), '2m 05s')
})

test('relative age', () => {
  const now = Date.UTC(2026, 11, 16, 12, 0, 0)
  assert.equal(f.formatRelative(now - 10_000, now), 'just now')
  assert.equal(f.formatRelative(now - 5 * 60_000, now), '5m ago')
  assert.equal(f.formatRelative(now - 3 * 3_600_000, now), '3h ago')
  assert.equal(f.formatRelative(now - 3 * 86_400_000, now), '3d ago')
  assert.equal(f.formatRelative(0, now), '—')
  // The date is the local one: noon local time is that date in every time zone.
  const localNoon = new Date(2026, 11, 16, 12).getTime()
  assert.equal(f.formatRelative(localNoon - 8 * 86_400_000, localNoon), '12/8')
})

test('age stays relative at any age; the list time turns into a date', () => {
  const now = Date.UTC(2026, 11, 16, 12, 0, 0)
  const iso = (ms) => new Date(now - ms).toISOString()
  const cases = [
    [30_000, 'just now'],
    [59 * 60_000, '59m ago'],
    [23 * 3_600_000, '23h ago'],
    [6 * 86_400_000, '6d ago'],
    [8 * 86_400_000, '8d ago'],
    [45 * 86_400_000, '45d ago'],
  ]
  for (const [ms, expected] of cases) assert.equal(f.formatAge(iso(ms), now), expected, String(ms))
  assert.equal(f.formatAge('not a date', now), '')
  assert.equal(f.formatAge(iso(-5_000), now), 'just now')
  assert.match(f.formatRelative(now - 45 * 86_400_000, now), /^\d+\/\d+$/)
})

test('bytes, megabytes and rates', () => {
  assert.equal(f.formatBytes(-1), '0 B')
  assert.equal(f.formatBytes(0), '0 B')
  assert.equal(f.formatBytes(999), '999 B')
  assert.equal(f.formatBytes(1023), '1023 B')
  assert.equal(f.formatBytes(1536), '1.5 KB')
  assert.equal(f.formatBytes(3.2 * 1024 * 1024), '3.2 MB')
  assert.equal(f.formatMegabytes(12.34 * 1024 * 1024), '12.3 MB')
  assert.equal(f.formatRate(null), '')
  assert.equal(f.formatRate(0), '')
  assert.equal(f.formatRate(10), '1 KB/s')
  assert.equal(f.formatRate(340 * 1024), '340 KB/s')
  assert.equal(f.formatRate(1.25 * 1024 * 1024), '1.3 MB/s')
})

test('percent, cost and token rate', () => {
  assert.equal(f.formatPercentNumber(95), '95')
  assert.equal(f.formatPercentNumber(95.54), '95.5')
  assert.equal(f.formatCost(0.0001), '$0.01')
  assert.equal(f.formatCost(1.23), '$1.23')
  assert.equal(f.formatCost(null), '—')
  assert.equal(f.formatTokensPerSecond(null), '—')
  assert.equal(f.formatTokensPerSecond(41.6), '42 tok/s')
})

test('a scale has four decimals', () => {
  assert.equal(f.formatScale(0.125), '0.1250')
  assert.equal(f.formatScale(1), '1.0000')
  assert.equal(f.formatScale(0.33333), '0.3333')
  assert.equal(f.formatScale(0), '0.0000')
})

test('clock and long date reject what is not a time', () => {
  assert.equal(f.formatClockTime(null), '—')
  assert.equal(f.formatClockTime(Number.NaN), '—')
  assert.equal(f.formatDateTimeLong(undefined), '—')
})

test('a clock time is the local hour and minute, two digits each, on a 24-hour clock', () => {
  // The separator is the locale's; the digits are not.
  const digits = (hour, minute) => f.formatClockTime(new Date(2026, 11, 16, hour, minute).getTime()).replace(/\D/g, '')
  assert.equal(digits(9, 5), '0905')
  assert.equal(digits(21, 5), '2105')
  assert.equal(digits(0, 0), '0000')
})

test('tool inputs summarise on one line', () => {
  assert.equal(f.formatToolInput('Read', { file_path: 'a/b.ts' }), 'a/b.ts')
  assert.equal(f.formatToolInput('Bash', { command: 'npm  test' }), 'npm test')
  assert.equal(f.formatToolInput('Grep', { pattern: 'x', path: 'src' }), '/x/ src')
})

test('more durations: missing, under a second, seconds and minutes', () => {
  assert.equal(f.formatDuration(undefined), '—')
  assert.equal(f.formatDuration(Number.NaN), '—')
  assert.equal(f.formatDuration(999.4), '999ms')
  assert.equal(f.formatDuration(1_000), '1.0s')
  assert.equal(f.formatDuration(59_949), '59.9s')
  assert.equal(f.formatDuration(119_500), '2m 00s')
  assert.equal(f.formatDuration(3_600_000), '60m 00s')
})

test('a duration that rounds up to the next unit prints in that unit', () => {
  const cases = [
    [999.4, '999ms'],
    [999.5, '1.0s'],
    [999.6, '1.0s'],
    [1_000, '1.0s'],
    [59_940, '59.9s'],
    [59_949, '59.9s'],
    [59_950, '1m 00s'],
    [59_999, '1m 00s'],
    [60_000, '1m 00s'],
  ]
  for (const [input, expected] of cases) assert.equal(f.formatDuration(input), expected, String(input))
})

test('durations from 0 to 130 s never print 1000ms or 60.0s and never go down', () => {
  const unit = { ms: 1, s: 1_000 }
  const printed = (text) => {
    const minutes = /^(\d+)m (\d\d)s$/.exec(text)
    if (minutes) return Number(minutes[1]) * 60_000 + Number(minutes[2]) * 1_000
    const [, value, suffix] = /^(\d+(?:\.\d)?)(ms|s)$/.exec(text)
    return Number(value) * unit[suffix]
  }
  let previous = -1
  for (let tenths = 0; tenths <= 1_300_000; tenths += 1) {
    const text = f.formatDuration(tenths / 10)
    assert.notEqual(text, '1000ms', String(tenths / 10))
    assert.ok(!text.startsWith('60.0s'), `${tenths / 10} printed ${text}`)
    const value = printed(text)
    assert.ok(value >= previous, `${tenths / 10} printed ${text}, below the previous value`)
    previous = value
  }
})

test('zero and negative durations print in ms, rounded', () => {
  const cases = [
    [0, '0ms'],
    [-0.4, '0ms'],
    [-0.6, '-1ms'],
    [-5, '-5ms'],
    [-2_000, '-2000ms'],
  ]
  for (const [input, expected] of cases) assert.equal(f.formatDuration(input), expected, String(input))
})

test('a rate below zero is empty; one MiB per second is MB/s', () => {
  assert.equal(f.formatRate(-5), '')
  assert.equal(f.formatRate(1024 * 1024), '1.0 MB/s')
  assert.equal(f.formatRate(1024 * 1024 - 1024), '1023 KB/s')
})

test('lines are counted at LF and CRLF; empty text has none', () => {
  assert.equal(f.countLines(''), 0)
  assert.equal(f.countLines('one'), 1)
  assert.equal(f.countLines('a\nb'), 2)
  assert.equal(f.countLines('a\r\nb\n'), 3)
})

test('a summary preview strips markdown onto one line', () => {
  const text = [
    '# Title',
    '',
    '**bold** and `code` and *it* and _u_',
    '- item',
    '1. one',
    '[link](http://x) | cell |',
    '```js',
    'x',
    '```',
    'end',
  ].join('\n')
  assert.equal(f.summaryPreview(text), 'Title bold and code and it and u item one link cell end')
})

test('a summary preview is cut at its limit with an ellipsis', () => {
  assert.equal(f.summaryPreview('abcde', 5), 'abcde')
  assert.equal(f.summaryPreview('abcdef', 5), 'abcd…')
  const long = f.summaryPreview('x'.repeat(221))
  assert.equal(long, `${'x'.repeat(219)}…`)
  assert.equal(f.summaryPreview('y'.repeat(220)), 'y'.repeat(220))
})

test('tool inputs: files, shells and searches', () => {
  const cases = [
    ['NotebookEdit', { notebook_path: 'n.ipynb' }, 'n.ipynb'],
    ['Write', { path: 'w.txt' }, 'w.txt'],
    ['Edit', { file_path: 7 }, '7'],
    ['Edit', { file_path: Number.NaN }, '—'],
    ['Bash', { command: Number.NEGATIVE_INFINITY }, '—'],
    ['PowerShell', { script: 'Get-Item   x' }, 'Get-Item x'],
    ['Bash', { description: 'list files' }, 'list files'],
    ['Grep', { glob: '*.ts' }, '*.ts'],
    ['Grep', { pattern: 'p', path: 'src', glob: '*.ts' }, '/p/ src'],
    ['Glob', { pattern: '**/*.ts', path: 'src' }, '**/*.ts'],
    ['Glob', { path: 'src' }, 'src'],
  ]
  for (const [name, input, expected] of cases) assert.equal(f.formatToolInput(name, input), expected, name)
})

test('tool inputs: web, agents and anything else as JSON', () => {
  const circular = {}
  circular.self = circular
  const cases = [
    ['WebFetch', { url: 'https://a.test/x' }, 'https://a.test/x'],
    ['WebSearch', { query: 'q \n x' }, 'q x'],
    ['Agent', { prompt: 'do it' }, 'do it'],
    ['Task', { description: 'd', prompt: 'p' }, 'd'],
    ['mcp__x__y', { a: 1, b: 'two' }, '{"a":1,"b":"two"}'],
    ['mcp__x__y', circular, ''],
  ]
  for (const [name, input, expected] of cases) assert.equal(f.formatToolInput(name, input), expected, name)
})

test('a tool input is cut to 150 characters with an ellipsis', () => {
  assert.equal(f.formatToolInput('Read', { file_path: 'a'.repeat(150) }), 'a'.repeat(150))
  assert.equal(f.formatToolInput('Read', { file_path: 'a'.repeat(151) }), `${'a'.repeat(149)}…`)
})

const NOW = Date.UTC(2026, 11, 16, 12, 0, 0)
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const KIB = 1024
const MIB = 1024 * 1024

test('a size, rate or age just below the next unit prints in that unit', () => {
  assert.equal(f.formatBytes(MIB - 1), '1.0 MB')
  assert.equal(f.formatBytes(1023.5), '1.0 KB')
  assert.equal(f.formatRate(MIB - 1), '1.0 MB/s')
  assert.equal(f.formatRelative(NOW - 59.7 * MINUTE, NOW), '1h ago')
  assert.equal(f.formatRelative(NOW - 23.7 * HOUR, NOW), '1d ago')
})

test('sizes, rates and ages below, at and above each unit step', () => {
  const age = (ms) => f.formatAge(new Date(NOW - ms).toISOString(), NOW)
  const cases = [
    [f.formatBytes, 512.4, '512 B'],
    [f.formatBytes, 1023.4, '1023 B'],
    [f.formatBytes, KIB, '1.0 KB'],
    [f.formatBytes, 1023.9 * KIB, '1023.9 KB'],
    [f.formatBytes, MIB, '1.0 MB'],
    [f.formatRate, 1023.4 * KIB, '1023 KB/s'],
    [f.formatRate, 1023.5 * KIB, '1.0 MB/s'],
    [f.formatRate, MIB + 1, '1.0 MB/s'],
    [age, 59.4 * MINUTE, '59m ago'],
    [age, 59.5 * MINUTE, '1h ago'],
    [age, HOUR, '1h ago'],
    [age, 23.4 * HOUR, '23h ago'],
    [age, 23.5 * HOUR, '1d ago'],
    [age, DAY, '1d ago'],
  ]
  for (const [format, input, expected] of cases) assert.equal(format(input), expected, String(input))
})

/**
 * Formats every input of an ascending range and reads the text back with `units`
 * (suffix → size, smallest first). A number never reaches the next unit's size,
 * and the value it stands for never goes down.
 */
function assertUnitsFollowRounding(format, inputs, units) {
  const suffixes = Object.keys(units)
  const pattern = new RegExp(`^(\\d+(?:\\.\\d)?) ?(${suffixes.join('|')})$`)
  let previous = -1
  for (const input of inputs) {
    const text = format(input)
    const [, number, suffix] = pattern.exec(text) ?? assert.fail(`${input} printed ${text}`)
    const next = units[suffixes[suffixes.indexOf(suffix) + 1]]
    const value = Number(number) * units[suffix]
    assert.ok(next === undefined || value < next, `${input} printed ${text}`)
    assert.ok(value >= previous, `${input} printed ${text}, below the previous value`)
    previous = value
  }
}

function* range(from, to, step) {
  for (let index = 0; from + index * step <= to; index += 1) yield from + index * step
}

test('sizes from 0 to 2 MiB never print 1024 B or 1024.0 KB and never go down', () => {
  assertUnitsFollowRounding(f.formatBytes, range(0, 2 * KIB, 0.25), { B: 1, KB: KIB, MB: MIB })
  assertUnitsFollowRounding(f.formatBytes, range(2 * KIB, 2 * MIB, 3), { B: 1, KB: KIB, MB: MIB })
})

test('rates from 1 B/s to 2 MiB/s never print 1024 KB/s and never go down', () => {
  assertUnitsFollowRounding(f.formatRate, range(1, 2 * MIB, 3), { 'KB/s': KIB, 'MB/s': MIB })
})

test('ages from 45 s to ten days never print 60m or 24h ago and never go down', () => {
  const units = { 'm ago': MINUTE, 'h ago': HOUR, 'd ago': DAY }
  const age = (ms) => f.formatAge(new Date(NOW - ms).toISOString(), NOW)
  assertUnitsFollowRounding(age, range(45_000, 10 * DAY, 5_000), units)
  const relative = (ms) => f.formatRelative(NOW - ms, NOW)
  assertUnitsFollowRounding(relative, range(45_000, 7 * DAY - 1, 5_000), units)
})

test('just below seven days the list time is 7d ago; at seven days it is a date', () => {
  assert.equal(f.formatRelative(NOW - 6.4 * DAY, NOW), '6d ago')
  assert.equal(f.formatRelative(NOW - 6.5 * DAY, NOW), '7d ago')
  assert.equal(f.formatRelative(NOW - 7 * DAY + 1, NOW), '7d ago')
  const localNoon = new Date(2026, 11, 16, 12).getTime()
  assert.equal(f.formatRelative(localNoon - 7 * DAY, localNoon), '12/9')
})

test('sizes, rates and ages of NaN, infinite, zero and negative inputs', () => {
  assert.equal(f.formatBytes(Number.NaN), '0 B')
  assert.equal(f.formatBytes(Number.POSITIVE_INFINITY), '0 B')
  assert.equal(f.formatBytes(-0), '0 B')
  assert.equal(f.formatRate(Number.NaN), '—')
  assert.equal(f.formatRate(Number.POSITIVE_INFINITY), '—')
  assert.equal(f.formatRelative(NOW + HOUR, NOW), 'just now')
  assert.equal(f.formatRelative(Number.NaN, NOW), '—')
  assert.equal(f.formatRelative(NOW, Number.NaN), '—')
})

test('a rate or a now that is not finite prints —; an unparsable age is empty', () => {
  const iso = new Date(NOW - 3 * HOUR).toISOString()
  const cases = [
    [f.formatRate, Number.NEGATIVE_INFINITY, '—'],
    [f.formatRate, null, ''],
    [f.formatRate, 0, ''],
    [(now) => f.formatRelative(NOW - HOUR, now), Number.POSITIVE_INFINITY, '—'],
    [(now) => f.formatRelative(NOW - HOUR, now), Number.NEGATIVE_INFINITY, '—'],
    [(now) => f.formatRelative(NOW - HOUR, now), NOW, '1h ago'],
    [(now) => f.formatAge(iso, now), Number.NaN, '—'],
    [(now) => f.formatAge(iso, now), Number.POSITIVE_INFINITY, '—'],
    [(now) => f.formatAge(iso, now), Number.NEGATIVE_INFINITY, '—'],
    [(now) => f.formatAge(iso, now), NOW, '3h ago'],
    [(now) => f.formatAge('not a date', now), NOW, ''],
    [(now) => f.formatAge('not a date', now), Number.NaN, ''],
  ]
  for (const [format, input, expected] of cases) assert.equal(format(input), expected, String(input))
})

test('megabytes, percent and scale that are not finite print —; a preview limit of NaN prints —', () => {
  const formats = [
    [f.formatMegabytes, 12.34 * MIB, '12.3 MB'],
    [f.formatPercentNumber, 95.54, '95.5'],
    [f.formatScale, 0.125, '0.1250'],
  ]
  for (const [format, finite, expected] of formats) {
    assert.equal(format(finite), expected, `${format.name} ${finite}`)
    for (const input of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      assert.equal(format(input), '—', `${format.name} ${input}`)
    }
  }
  const previews = [[5, 'abcd…'], [Number.NaN, '—'], [Number.POSITIVE_INFINITY, 'abcdef'], [Number.NEGATIVE_INFINITY, '…']]
  for (const [max, expected] of previews) assert.equal(f.summaryPreview('abcdef', max), expected, `preview ${max}`)
})
