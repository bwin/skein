// Where uploaded files live, and the one permission rule that lets a Claude
// process read its own session's folder there.
//
//   <root>/staging/<id>/               uploaded, not sent yet
//   <root>/sessions/<session id>/<id>/ sent to that session
//
// The default root is the user's application data folder; SKEIN_ATTACHMENTS_DIR
// moves it. Nothing here creates a folder.
import { realpathSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { hasControl } from './attachment-checks.mjs'

const UUID_RE = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

/** Lowercase only: `A…` and `a…` would be one folder on Windows and macOS. */
export const isUuid = (value) => typeof value === 'string' && UUID_RE.test(value)

export function defaultAttachmentsRoot(
  platform = process.platform,
  env = process.env,
  home = os.homedir(),
) {
  if (platform === 'win32') {
    const { join } = path.win32
    return join(env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'Skein', 'attachments')
  }
  const { join, isAbsolute } = path.posix
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'Skein', 'attachments')
  }
  const data = env.XDG_DATA_HOME
  return join(data && isAbsolute(data) ? data : join(home, '.local', 'share'), 'skein', 'attachments')
}

/** The configured root. Read on every call, so a test can set it after import. */
export function attachmentsRoot() {
  return path.resolve(process.env.SKEIN_ATTACHMENTS_DIR?.trim() || defaultAttachmentsRoot())
}

/**
 * The root with links resolved, as Claude compares paths; the part that does
 * not exist yet is kept as written. A drive letter that stands for a network
 * share stays a drive letter.
 */
export function realRoot(dir) {
  let head = dir
  const tail = []
  for (;;) {
    try {
      const real = realpathSync.native(head)
      const share = real.startsWith('\\\\') && !head.startsWith('\\\\')
      return path.join(share ? head : real, ...tail)
    } catch {
      const parent = path.dirname(head)
      if (parent === head) return dir
      tail.unshift(path.basename(head))
      head = parent
    }
  }
}

/**
 * CLI arguments that allow reading one session's folder, and nothing else.
 * `[]` when no exact rule can be written: the CLI reads rules as patterns, so
 * a path with a wildcard could allow more than the folder. Brackets are
 * escaped (an unescaped `[ab]` is a set). `* ?`, control characters, a
 * backslash in a POSIX name and network paths get no rule.
 * @param {string} root
 * @param {string} sessionId
 * @param {string} [platform]
 */
export function readRuleArgs(root, sessionId, platform = process.platform) {
  if (!isUuid(sessionId)) return []
  const windows = platform === 'win32'
  const absolute = windows ? /^[A-Za-z]:\\/.test(root) : /^\/(?!\/)/.test(root)
  if (!absolute || /[*?]/.test(root) || hasControl(root)) return []
  if (!windows && root.includes('\\')) return []
  const slashed = windows
    ? `/${root[0].toLowerCase()}${root.slice(2).replaceAll('\\', '/')}`
    : root
  const escaped = slashed.replace(/[()[\]{}!#]/g, '\\$&').replace(/\/+$/, '')
  return ['--allowedTools', `Read(/${escaped}/sessions/${sessionId}/**)`]
}
