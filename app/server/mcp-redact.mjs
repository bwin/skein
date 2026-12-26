// Redaction for the MCP consent sheet: turns a project server's command,
// arguments and URL into the text the sheet shows, with secret values masked,
// and decides whether an env or header value looks like a credential.
// Nothing here reads files or starts a server; mcp-consent.mjs calls it.

// Names that must never be shown with a value. Used for KEY=value arguments,
// for flags that hide the next word, and for query strings in URLs.
export const SECRET_WORD_RE =
  /(?:token|secret|password|passwd|passphrase|api[-_]?key|apikey|access[-_]?key|private[-_]?key|credential|authorization|bearer|cookie|session[-_]?id|client[-_]?secret)/i

// Flags whose value, the next argument or after `=`, is always masked.
const VALUE_FLAG_RE =
  /^--?(?:headers?|env|env-file|api-key|token|secret|password|auth|authorization)$/i

function redactUrl(value) {
  let text = String(value)
  // scheme://user:pass@host -> scheme://***@host, including when the URL is
  // embedded after `--url=` or in a longer argument.
  text = text.replace(
    /([a-z][a-z0-9+.-]*:\/\/)([^/?#@\s]+)@/gi,
    (_match, scheme) => `${scheme}***@`,
  )
  // Query parameters that look like credentials keep only their name.
  text = text.replace(
    /([?&][^=&#\s]+)=([^&#\s]*)/g,
    (match, name) =>
      SECRET_WORD_RE.test(name) ? `${name}=***` : match,
  )
  return text
}

function redactText(value) {
  let text = redactUrl(value)
  text = text.replace(/\bBearer\s+[^\s]+/gi, 'Bearer ***')
  return text
}

// `NAME=value`: a name that may start with dashes, then the value.
const KEY_VALUE_RE = /^(-{0,2}[A-Za-z_][A-Za-z0-9_.-]*)=([\s\S]*)$/

// A path (answer 130a): it starts like one (`/`, `./`, `../`, `~/`, `C:\`,
// `C:/`, `\\`) and has a second separator.
const PATH_RE = /^(?:\/|\.\.?\/|~\/|[A-Za-z]:[\\/]|\\\\)[^/\\]*[/\\]/

/** `inPath`: the value is a part with a separator of a quoted path with
 *  blanks (answer 132a), and is shown like the path it belongs to. */
function looksLikeSecret(value, inPath = false) {
  const text = String(value)
  if (!text) return false
  if (/^(?:sk-|pk-|ghp_|gho_|ghu_|ghs_|github_pat_|xox[baprs]-|AKIA|ASIA|eyJ)/.test(text)) {
    return true
  }
  // A path, alone or as the value of NAME=value, is not hidden for its shape.
  // Only a path that starts with `/` can match the class below; the other
  // starts have a character outside it.
  if (inPath || PATH_RE.test(KEY_VALUE_RE.exec(text)?.[2] ?? text)) return false
  // Long unbroken token/hash-like values.
  return /^[A-Za-z0-9_+/=-]{32,}$/.test(text) && /[0-9]/.test(text)
}

// Auth scheme words: the credential follows as the next word.
const AUTH_SCHEME = '(?:Bearer|Basic|Token)'
const AUTH_SCHEME_VALUE_RE = new RegExp(`^${AUTH_SCHEME}\\s+`, 'i')
const AUTH_SCHEME_WORD_RE = new RegExp(`^${AUTH_SCHEME}$`, 'i')

/** True when an env/header value itself looks like a credential. The value is
 *  never returned; this only decides whether the row says "secrets hidden". */
export function valueLooksSecret(value) {
  if (typeof value !== 'string') return false
  const text = value.trim()
  if (!text) return false
  return AUTH_SCHEME_VALUE_RE.test(text) || looksLikeSecret(text)
}

function maskArg(value) {
  const arg = String(value)
  return arg ? '***' : arg
}

/** A hiding flag hides the word after it: a fixed flag, or a flag without `=`
 *  whose name holds a secret word. */
const isHidingFlag = (/** @type {string} */ arg) =>
  VALUE_FLAG_RE.test(arg) || (/^-[^=]*$/.test(arg) && SECRET_WORD_RE.test(arg))

/** Redact one argv vector. `inPath` holds the places of the parts of a quoted
 *  path (see `looksLikeSecret`); `joined` the places of the parts that belong
 *  to the same word or `args` entry as the part before them, which are hidden
 *  with it.
 *  Returns { args, masked }. */
function sanitizeArgs(rawArgs, inPath = new Set(), joined = new Set()) {
  let redactNext = false
  let hidingEntry = false
  let masked = false
  const args = []

  for (const [at, raw] of rawArgs.entries()) {
    const arg = String(raw)
    const pathPart = inPath.has(at)
    hidingEntry = redactNext || (hidingEntry && joined.has(at))
    if (hidingEntry) {
      // Masked unseen; a hiding flag or an auth scheme word here hides the
      // word after it too.
      redactNext = isHidingFlag(arg) || AUTH_SCHEME_WORD_RE.test(arg)
      masked = true
      args.push(maskArg(arg))
      continue
    }
    if (isHidingFlag(arg)) {
      args.push(looksLikeSecret(arg, pathPart) ? maskArg(arg) : redactText(arg))
      redactNext = true
      masked = true
      continue
    }

    const keyValue = KEY_VALUE_RE.exec(arg)
    if (keyValue && (VALUE_FLAG_RE.test(keyValue[1]) ||
      SECRET_WORD_RE.test(keyValue[1]) || looksLikeSecret(keyValue[2], pathPart))) {
      masked = true
      args.push(`${keyValue[1]}=***`)
      continue
    }

    if (looksLikeSecret(arg, pathPart)) {
      masked = true
      args.push(maskArg(arg))
      continue
    }

    const redacted = redactText(arg)
    if (redacted !== arg) masked = true
    args.push(redacted)
  }

  return { args, masked }
}

// A word of the command: quoted parts keep their quotes, an unterminated quote
// runs to the end, and anything else up to the next blank or quote.
const COMMAND_WORD_RE = /((?:"[^"]*"?|'[^']*'?|[^\s"'])+)/

// A first word without `=` is the program; `NAME=value` is an assignment.
const PROGRAM_WORD_RE = /^[^=]+$/

// A text hidden whole, or all after its `=`.
const WHOLE_MASK_RE = /^(?:[^\s"'=]*=)?\*\*\*$/

/** The blank-separated segments of a word. @param {string} text */
const segments = (text) => text.split(/\s+/).filter(Boolean)

/** What is shown of a segment that both judgements saw: the
 *  quote-free form when it hides something and the form as written is not
 *  hidden whole. */
const pick = (/** @type {string} */ written, /** @type {string} */ asWritten, /** @type {string} */ unquoted) =>
  unquoted !== written && !WHOLE_MASK_RE.test(asWritten) ? unquoted : asWritten

/**
 * `redactText` over the segments of the odd-place words of `texts` as one
 * text: a segment after a `Bearer` segment is hidden, also across words.
 * Returns each word's segments by word index.
 * @param {string[]} texts
 */
function redactSegments(texts) {
  const tagged = texts.flatMap((text, i) =>
    (i % 2 === 1 ? segments(text).map((seg) => /** @type {[number, string]} */ ([i, seg])) : []))
  const judged = redactText(tagged.map(([, seg]) => seg).join(' ')).split(' ')
  /** @type {Map<number, string[]>} */
  const byWord = new Map()
  tagged.forEach(([i], n) => byWord.set(i, [...(byWord.get(i) ?? []), judged[n]]))
  return byWord
}

/**
 * The command and the args judged with their quote characters taken out
 * (answers 132a and 141a): each segment of a word or an `args` entry (from
 * `firstArg` on) without its quotes is one part; the parts after the
 * program's first part are one argv. A part with a separator of a word that
 * is a path (`PATH_RE`) is judged as part of that path; the parts after the
 * first of a word or an `args` entry are hidden with it. Returns, by word index, each
 * segment as written or, where this judgement hides something in it, its
 * quote-free shown form (never for the program's first part); and whether it
 * masked anything.
 * @param {string[]} words @param {number} skip @param {number} firstArg
 */
function judgeUnquoted(words, skip, firstArg) {
  const parts = words.flatMap((word, i) => {
    const text = word.replace(/["']/g, '')
    const isPath = PATH_RE.test(text)
    // An `args` entry with no segment without its quotes is still one
    // argument, judged as written.
    const found = segments(text).length || i < firstArg ? segments(text) : [word]
    return i % 2 === 1 ? found.map((part) => ({ word: i, part, inPath: isPath && /[/\\]/.test(part) })) : []
  })
  const program = skip && parts[0]?.word === 1 ? 1 : 0
  const judgedParts = parts.slice(program)
  const argv = judgedParts.map(({ part }) => part)
  const inPath = new Set(judgedParts.flatMap(({ inPath: isPathPart }, at) => (isPathPart ? [at] : [])))
  const joined = new Set(judgedParts.flatMap(({ word }, at) => (judgedParts[at - 1]?.word === word ? [at] : [])))
  const { args: shown, masked } = sanitizeArgs(argv, inPath, joined)
  const commandShown = [...parts.slice(0, program).map(({ part }) => part), ...shown.slice(0, judgedParts.length)]
  // One text per word again, so that `redactSegments` tags the parts by word.
  const judged = redactSegments(words.map((_word, i) => commandShown.filter((_part, n) => parts[n].word === i).join(' ')))
  /** @type {Map<number, string[]>} */
  const byWord = new Map()
  words.forEach((word, i) => {
    if (i % 2 !== 1) return
    // A segment of only quote characters has no part.
    const own = [...(judged.get(i) ?? [])]
    if (i >= firstArg && !segments(word.replace(/["']/g, '')).length) {
      byWord.set(i, own)
      return
    }
    let isProgram = program === 1 && i === 1
    byWord.set(i, segments(word).map((seg) => {
      const part = seg.replace(/["']/g, '')
      const shownPart = part ? own.shift() : part
      const keep = isProgram && part !== ''
      if (keep) isProgram = false
      return !keep && shownPart !== part && shownPart !== undefined ? shownPart : seg
    }))
  })
  return { segments: byWord, masked }
}

/**
 * The shown form of a command word or an `args` entry: as written when neither
 * judgement hides anything in it; otherwise its segments joined by one blank,
 * each as the judgement that hides more of it shows it.
 * @param {string} word @param {string} asWritten the word after today's argv
 *   rules @param {string[]} today its segments after `redactText`
 * @param {string[]} unquoted its segments as the quote-free judgement shows them
 */
function shownWord(word, asWritten, today, unquoted) {
  if (WHOLE_MASK_RE.test(asWritten)) return today.join(' ')
  // A word or entry hidden in all its parts is one hidden argument.
  const parts = unquoted.filter((seg) => seg.replace(/["']/g, ''))
  if (parts.length > 0 && parts.every((seg) => seg === '***')) return '***'
  const written = segments(word)
  const shown = written.map((seg, k) => pick(seg, today[k], unquoted[k]))
  return shown.every((seg, k) => seg === written[k]) ? word : shown.join(' ').replace(/["']/g, '')
}

/**
 * The command, its arguments and the URL as the consent sheet shows them.
 * `rawCommand` and `rawUrl` are trimmed strings, `rawArgs` an array of strings.
 * Returns `{ command, args, url, masked }`: `command` and `url` are the
 * redacted text, `args` the redacted arguments one by one, and `masked` is
 * true when anything was replaced anywhere.
 */
export function redactLaunch(rawCommand, rawArgs, rawUrl) {
  // Splitting on a capturing pattern keeps every character: the words land at
  // the odd places and the text between them, spacing as written, at the even
  // places. Joining the pieces again gives the command back exactly.
  const words = rawCommand.split(COMMAND_WORD_RE)
  // The program word names what runs and is not an argument: its first part
  // is shown as written, and only the quote-free judgement looks at the parts
  // after it. A first word `NAME=value` is not a program but an assignment
  // that can carry a secret, so it is redacted like an argument.
  const firstWord = words[1] ?? '='
  const skip = PROGRAM_WORD_RE.test(firstWord) ? 1 : 0
  const isRedactedWord = (i) => i % 2 === 1 && i > 2 * skip
  const commandArgs = words.filter((_word, i) => isRedactedWord(i))
  // The command's words and the args are one argv, so a secret flag that ends
  // the command hides the first argument.
  const argv = [...commandArgs, ...rawArgs]
  const { args: shown, masked: argsMasked } = sanitizeArgs(argv)
  const asWritten = words.map((word, i) => (isRedactedWord(i) ? shown[(i - 1) / 2 - skip] : word))
  // A quoted word or `args` entry is also judged without its quotes; whatever
  // either judgement hides stays hidden. The args follow the command's words
  // at the odd places, entry j at `words.length + 2 * j`.
  const today = redactSegments(asWritten)
  const unquoted = judgeUnquoted([...words, ...rawArgs.flatMap((arg) => [arg, ''])], skip, words.length)
  const args = shown.slice(argv.length - rawArgs.length).map((arg, j) => {
    const own = unquoted.segments.get(words.length + 2 * j) ?? []
    return shownWord(rawArgs[j], arg, segments(arg), own)
  })
  const shownWords = asWritten.map((text, i) => {
    const own = unquoted.segments.get(i) ?? []
    // The program word stays as written unless the quote-free judgement hides
    // something in the parts after its first.
    if (i % 2 !== 1 || (!isRedactedWord(i) && own.join(' ') === segments(text).join(' '))) return text
    return shownWord(words[i], text, today.get(i) ?? [], own)
  })
  const command = redactText(shownWords.join(''))
  const url = redactUrl(rawUrl)
  // Anything replaced anywhere counts as masked:
  const masked = argsMasked || unquoted.masked || command !== rawCommand || url !== rawUrl || args.some((arg, j) => arg !== rawArgs[j])
  return { command, args, url, masked }
}
