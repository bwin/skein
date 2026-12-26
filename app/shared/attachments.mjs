// Attachment contract: MIME and extension tables, size and count limits, and
// the note the server writes for a file the agent reads from disk.

const MB = 1024 * 1024

// --- limits ----------------------------------------------------------------

/** Per file, raster image. Enforced by the browser and by the upload route. */
export const MAX_IMAGE_BYTES = 10 * MB
/** Per file, anything else. Enforced by the browser and by the upload route. */
export const MAX_FILE_BYTES = 25 * MB
/** Attachments on one message (send route and transcript parsing). */
export const MAX_ATTACHMENTS_PER_MESSAGE = 8
/** Ids in one lookup of stored files. The browser asks again for the rest. */
export const MAX_LOOKUP_IDS = 1000
/** Sum of one message's attachments. Enforced by the browser only. */
export const MAX_MESSAGE_TOTAL_BYTES = 40 * MB
/** Raster images travel inline as base64; their sum per message. Server only. */
export const MAX_INLINE_IMAGE_BYTES = 4 * MB
/**
 * Replay payload: a larger base64 preview would never render, so the loader
 * drops it and the browser refuses it.
 */
export const MAX_INLINE_PREVIEW_BASE64 = 6 * MB

// --- images ----------------------------------------------------------------

/** The raster types the product accepts, with the display label and extension. */
export const RASTER_IMAGES = /** @type {const} */ ([
  { mime: 'image/png', label: 'PNG', ext: 'png' },
  { mime: 'image/jpeg', label: 'JPEG', ext: 'jpg' },
  { mime: 'image/gif', label: 'GIF', ext: 'gif' },
  { mime: 'image/webp', label: 'WebP', ext: 'webp' },
])

/** Strict set: what a CLI user frame may carry and what the tray calls an image. */
/** @type {Set<string>} */
export const RASTER_IMAGE_MIMES = new Set(RASTER_IMAGES.map((item) => item.mime))

/** Lenient pattern used when reading a transcript: also accepts `image/jpg`. */
export const RASTER_REPLAY_MIME_RE = /^image\/(png|jpe?g|gif|webp)$/i

/** A preview URL the renderer may put in an `<img>`. */
export const PREVIEW_URL_RE =
  /^(blob:|data:image\/(png|jpeg|gif|webp);base64,)/i

/**
 * @param {unknown} mime
 * @returns {boolean} True for a raster image type, case-insensitive.
 */
export function isRasterImageMime(mime) {
  return RASTER_IMAGE_MIMES.has(String(mime ?? '').toLowerCase())
}

// --- stored files ----------------------------------------------------------

/**
 * Extensions the upload route stores a verified type under (with the dot).
 * Unknown types are stored as `.bin`; the display name keeps its own extension.
 */
export const STORED_EXTENSIONS = new Map([
  ...RASTER_IMAGES.map((item) => /** @type {[string, string]} */ ([item.mime, `.${item.ext}`])),
  ['application/pdf', '.pdf'],
  ['application/json', '.json'],
  ['application/msword', '.doc'],
  ['application/vnd.ms-excel', '.xls'],
  ['application/vnd.ms-powerpoint', '.ppt'],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.docx',
  ],
  [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.xlsx',
  ],
  [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.pptx',
  ],
  ['application/zip', '.zip'],
  ['text/csv', '.csv'],
  ['text/markdown', '.md'],
  ['text/plain', '.txt'],
  ['text/xml', '.xml'],
  ['application/xml', '.xml'],
])

// --- replay (transcript) ---------------------------------------------------

/**
 * The generic types a replayed attachment is named by. A subset of the stored
 * types: Office documents replay as `bin` today, on the server and in the
 * browser alike.
 */
const REPLAY_FILE_MIMES = [
  'application/pdf',
  'application/json',
  'application/zip',
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/xml',
]

/** mime to extension (no dot) for a replayed attachment. */
export const REPLAY_MIME_EXTENSIONS = new Map([
  ...RASTER_IMAGES.map((item) => /** @type {[string, string]} */ ([item.mime, item.ext])),
  ...REPLAY_FILE_MIMES.map((mime) => /** @type {[string, string]} */ ([
    mime,
    /** @type {string} */ (STORED_EXTENSIONS.get(mime)).slice(1),
  ])),
])

/** extension (no dot, lowercase) to mime for a replayed attachment. */
export const REPLAY_NAME_MIMES = new Map([
  ...[...REPLAY_MIME_EXTENSIONS].map(([mime, ext]) => /** @type {[string, string]} */ ([ext, mime])),
  ['jpeg', 'image/jpeg'],
])

/**
 * @param {unknown} mime
 * @returns {string} The replay extension (no dot), `bin` when unknown.
 */
export function extensionForMime(mime) {
  return REPLAY_MIME_EXTENSIONS.get(String(mime ?? '').toLowerCase()) ?? 'bin'
}

/**
 * The name a replayed image or document is shown under: the transcript does not
 * keep one, so it is made up from its place among the files of that prompt.
 * @param {'image' | 'document'} kind
 * @param {number} ordinal Position among files of the same kind, from 0.
 * @param {unknown} mime
 * @returns {string} For example `image-1.png`.
 */
export function replayName(kind, ordinal, mime) {
  return `${kind}-${ordinal + 1}.${extensionForMime(mime)}`
}

/**
 * @param {unknown} name A file name or URL; a query or hash is ignored.
 * @returns {string} The MIME type its extension implies.
 */
export function mimeForName(name) {
  const clean = String(name ?? '').split(/[?#]/)[0]
  const extension = clean.includes('.')
    ? (clean.split('.').pop() ?? '').toLowerCase()
    : ''
  return REPLAY_NAME_MIMES.get(extension) ?? 'application/octet-stream'
}

/**
 * The note the server writes for a generic file: its name and the absolute path
 * the agent's Read tool opens. App-generated metadata, not a user prompt.
 */
export const ATTACHMENT_NOTE_RE =
  /^\[Attached file: ([\s\S]+) at ((?:[A-Za-z]:[\\/]|\/)[\s\S]+)\]$/

/**
 * The note for a generic file; `parseAttachmentNote` reads it back.
 * @param {string} name
 * @param {string} filePath Absolute path.
 */
export function formatAttachmentNote(name, filePath) {
  return `[Attached file: ${name} at ${filePath}]`
}

/**
 * @param {string} text
 * @returns {{ name: string, path: string } | null}
 */
export function parseAttachmentNote(text) {
  const match = ATTACHMENT_NOTE_RE.exec(String(text ?? '').trim())
  return match ? { name: match[1].trim(), path: match[2].trim() } : null
}

/**
 * @param {unknown} base64
 * @returns {number} Decoded byte length of a base64 string.
 */
export function base64Bytes(base64) {
  const clean = String(base64 ?? '').replace(/\s+/g, '')
  if (!clean) return 0
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding)
}

/**
 * @param {number} bytes
 * @returns {string} A whole-megabyte limit as the upload errors word it.
 */
export function formatLimit(bytes) {
  return `${Math.round(bytes / MB)} MB`
}
