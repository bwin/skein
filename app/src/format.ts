function asText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '—'
  return ''
}

function oneLine(value: string, max = 150): string {
  const compact = value.replace(/\s+/g, ' ').trim()
  if (compact.length <= max) return compact
  return `${compact.slice(0, max - 1)}…`
}

export function formatToolInput(name: string, input: Record<string, unknown>): string {
  const tool = name.toLowerCase()
  const filePath =
    asText(input.file_path) || asText(input.path) || asText(input.notebook_path)

  if (tool === 'read' || tool === 'write' || tool === 'edit' || tool === 'multiedit' || tool === 'notebookedit') {
    return oneLine(filePath)
  }
  if (tool === 'bash' || tool === 'powershell') {
    return oneLine(asText(input.command) || asText(input.script) || asText(input.description))
  }
  if (tool === 'grep') {
    const pattern = asText(input.pattern)
    const scope = filePath || asText(input.glob)
    return oneLine([pattern ? `/${pattern}/` : '', scope].filter(Boolean).join('  '))
  }
  if (tool === 'glob') {
    return oneLine(asText(input.pattern) || filePath)
  }
  if (tool === 'webfetch') {
    return oneLine(asText(input.url))
  }
  if (tool === 'websearch') {
    return oneLine(asText(input.query))
  }
  if (tool === 'task' || tool === 'agent') {
    return oneLine(asText(input.description) || asText(input.prompt))
  }

  try {
    const json = JSON.stringify(input)
    return oneLine(json ?? '')
  } catch {
    return ''
  }
}

/** Values strictly above this render in millions; 999,000 itself stays `999k`. */
const M_FORMAT_ABOVE = 999_000

function trimTenths(value: number, suffix: string): string {
  const text = value.toFixed(1)
  return `${text.endsWith('.0') ? text.slice(0, -2) : text}${suffix}`
}

/**
 * Token and context-window counts. Every surface uses this one formatter;
 * there is deliberately no exact variant.
 *
 * Under 1,000 the count prints plainly (`0`, `40`, `999`). From 1,000 it is
 * k-only up to 999k: one decimal below 10k with a trailing `.0` dropped
 * (`1k`, `9.4k`), integer at 10k and above (`10k`, `44k`, `999k`). Above 999k
 * it is millions with one decimal and a trailing `.0` dropped (`1M`, `1.2M`).
 */
export function formatTokens(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  const tokens = Math.max(0, value)
  if (tokens > M_FORMAT_ABOVE) return trimTenths(tokens / 1_000_000, 'M')
  if (Math.round(tokens) < 1_000) return String(Math.round(tokens))
  if (tokens < 10_000) return trimTenths(tokens / 1_000, 'k')
  return `${Math.round(tokens / 1_000)}k`
}

/** `999ms`, `4.7s`, `2m 05s`. The unit follows the rounded value, never the raw one. */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—'
  if (Math.round(ms) < 1_000) return `${Math.round(ms)}ms`
  const tenths = (ms / 1_000).toFixed(1)
  if (Number(tenths) < 60) return `${tenths}s`
  const totalSeconds = Math.round(ms / 1_000)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`
}

export function formatCost(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  // Costs are only meaningful to the cent, and the product rounds up: a
  // $0.0001 session reads as $0.01, not $0.00. The epsilon keeps exact cents
  // (e.g. 1.23) from rounding up due to binary floating point.
  const cents = Math.ceil(Math.max(0, value) * 100 - 1e-9) / 100
  return `$${cents.toFixed(2)}`
}

/**
 * The age as `just now`, `5m ago`, `3h ago` or `12d ago`; never a date. The
 * unit follows the rounded value, never the raw one: 59.7 min is `1h ago`.
 */
function ageWords(delta: number): string {
  if (delta < 45_000) return 'just now'
  const minutes = Math.max(1, Math.round(delta / 60_000))
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(delta / 3_600_000)
  if (hours < 24) return `${hours}h ago`
  return `${Math.round(delta / 86_400_000)}d ago`
}

/**
 * Compact time for the session list and the palette: relative for a week, then
 * an absolute `month/day`. Use `formatAge` for a value that must stay relative.
 */
export function formatRelative(timestamp: number, now = Date.now()): string {
  if (!timestamp || !Number.isFinite(timestamp) || !Number.isFinite(now)) return '—'
  const delta = Math.max(0, now - timestamp)
  if (delta >= 7 * 24 * 60 * 60_000) {
    const date = new Date(timestamp)
    return `${date.getMonth() + 1}/${date.getDate()}`
  }
  return ageWords(delta)
}

/**
 * Age of an ISO timestamp that stays relative at any age (`10d ago`,
 * `45d ago`), as the model catalog shows it. Empty when it does not parse;
 * otherwise `—` when `now` is not finite. Not `formatRelative`: that one turns
 * into a date after seven days.
 */
export function formatAge(iso: string, now = Date.now()): string {
  const at = Date.parse(iso)
  if (!Number.isFinite(at)) return ''
  return Number.isFinite(now) ? ageWords(Math.max(0, now - at)) : '—'
}

/** `1,234`; under 1,000 the count prints plainly. Grouping follows the locale. */
export function formatCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return Math.abs(value) < 1_000 ? String(value) : value.toLocaleString()
}

const BYTES_PER_KB = 1024
const BYTES_PER_MB = 1024 * 1024

/**
 * Attachment and file sizes: `512 B`, `1.5 KB`, `3.2 MB`; bytes are whole. The
 * unit follows the rounded value, never the raw one: 1,048,575 B is `1.0 MB`.
 */
export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size < 0) return '0 B'
  const bytes = Math.round(size)
  if (bytes < BYTES_PER_KB) return `${bytes} B`
  const kilobytes = (size / BYTES_PER_KB).toFixed(1)
  if (Number(kilobytes) < BYTES_PER_KB) return `${kilobytes} KB`
  return `${(size / BYTES_PER_MB).toFixed(1)} MB`
}

/** A download or model size, always in megabytes: `12.3 MB`; `—` when not finite. */
export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes)) return '—'
  return `${(bytes / BYTES_PER_MB).toFixed(1)} MB`
}

/**
 * A transfer rate: `1.2 MB/s`, `340 KB/s`; empty when there is no rate, `—` when
 * it is not finite. The unit follows the rounded value: 1,048,575 B/s is `1.0 MB/s`.
 */
export function formatRate(bytesPerSecond: number | null): string {
  if (typeof bytesPerSecond === 'number' && !Number.isFinite(bytesPerSecond)) return '—'
  if (!bytesPerSecond || bytesPerSecond <= 0) return ''
  const kilobytes = Math.max(1, Math.round(bytesPerSecond / BYTES_PER_KB))
  if (kilobytes < BYTES_PER_KB) return `${kilobytes} KB/s`
  return `${(bytesPerSecond / BYTES_PER_MB).toFixed(1)} MB/s`
}

/** One decimal, a trailing `.0` dropped: `95`, `95.5`. No percent sign; `—` when not finite. */
export function formatPercentNumber(value: number): string {
  if (!Number.isFinite(value)) return '—'
  const text = value.toFixed(1)
  return text.endsWith('.0') ? text.slice(0, -2) : text
}

/** A ratio with four decimals: `0.1250`, `—` when not finite. For the minimap's measured attributes. */
export function formatScale(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return value.toFixed(4)
}

/** `12 tok/s`, or `—` when no rate was recorded. */
export function formatTokensPerSecond(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${Math.max(0, Math.round(value))} tok/s`
}

/** `14:05` (24-hour, local) for a finished turn; `—` when unknown. */
export function formatClockTime(epoch: number | null | undefined): string {
  if (epoch === null || epoch === undefined || !Number.isFinite(epoch)) return '—'
  const date = new Date(epoch)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

/** `Monday, December 14, 2026 at 14:05` (locale wording) for a tooltip. */
export function formatDateTimeLong(epoch: number | null | undefined): string {
  if (epoch === null || epoch === undefined || !Number.isFinite(epoch)) return '—'
  const date = new Date(epoch)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function countLines(text: string): number {
  if (!text) return 0
  return text.split(/\r?\n/).length
}

export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function stripMarkdown(text: string): string {
  return normalizeWhitespace(
    text
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/(^|\s)\*([^*\n]+)\*/g, '$1$2')
      .replace(/(^|\s)_([^_\n]+)_/g, '$1$2')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/^\s*[-*+]\s+/gm, '')
      .replace(/^\s*\d+\.\s+/gm, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/\|/g, ' '),
  )
}

export function summaryPreview(text: string, max = 220): string {
  if (Number.isNaN(max)) return '—'
  const compact = stripMarkdown(text)
  if (compact.length <= max) return compact
  return `${compact.slice(0, max - 1)}…`
}
