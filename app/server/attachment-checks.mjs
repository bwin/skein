// What an upload claims about itself, checked: its display name, its declared
// type and, for images, the bytes it really starts with.
import path from 'node:path'

const MAX_NAME_LENGTH = 120

/** Basename only, no control/bidi characters, no Windows-hostile punctuation. */
export function sanitizeFilename(value) {
  let name = typeof value === 'string' ? value : ''
  name = name.replace(/\\/g, '/').split('/').pop() ?? ''
  name = name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '')

  if (name.length > MAX_NAME_LENGTH) {
    const extension = path.extname(name).slice(0, 12)
    const stem = name.slice(0, Math.max(1, MAX_NAME_LENGTH - extension.length))
    name = `${stem}${extension}`.slice(0, MAX_NAME_LENGTH)
  }

  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)) {
    name = `_${name}`
  }
  return name || 'attachment'
}

/** Any control character, line breaks included. */
export const hasControl = (text) => [...text].some((char) => char < ' ' || char === '\u007f')

/** A display name as `sanitizeFilename` leaves one: no path, nothing hidden. */
export function isPlainName(value) {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 2 * MAX_NAME_LENGTH &&
    !/[\\/]/.test(value) &&
    !hasControl(value)
  )
}

/** Decode the percent-encoded X-Skein-Filename header, then sanitize it. */
export function filenameFromHeader(value) {
  if (typeof value !== 'string' || !value) return 'attachment'
  try {
    return sanitizeFilename(decodeURIComponent(value))
  } catch {
    return sanitizeFilename(value)
  }
}

/** The declared type without parameters; octet-stream when it is unusable. */
export function normalizeMime(value) {
  const mime = String(value ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  return mime && mime.length <= 200 ? mime : 'application/octet-stream'
}

/** The raster type a buffer starts with, or null. Magic bytes only. */
export function sniffImageMime(head) {
  const bytes = Buffer.isBuffer(head) ? head : Buffer.from(head ?? [])
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }
  if (bytes.length >= 6) {
    const gif = bytes.subarray(0, 6).toString('ascii')
    if (gif === 'GIF87a' || gif === 'GIF89a') return 'image/gif'
  }
  if (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }
  return null
}
