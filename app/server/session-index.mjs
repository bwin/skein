// Cheap metadata index over ~/.claude/projects/<slug>/<session-id>.jsonl.
//
// The disk format is an internal log: top-level `user`/`assistant` entries are
// the transcript, everything else is bookkeeping. For the session list we only
// need a title, cwd, timestamps, cost and subagent count, so we read the head
// for the first prompt and the tail for `cost-state`. Only the search for the
// last prompt's permission mode reads further back, until it has found one.
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { UNTITLED_SESSION_TITLE, cleanTitle } from '../shared/session-title.mjs'
import { firstUserPrompt } from './first-prompt.mjs'
import { parseJsonLine, splitLines } from './json-lines.mjs'
import { lastModeIn, lastPromptMode } from './last-mode.mjs'
import { recordedEffort, recordedModel } from './session-settings.mjs'
import { numberValue } from './values.mjs'

export const DEFAULT_CWD = fileURLToPath(new URL('../../', import.meta.url))

export const DEFAULT_PROJECTS_DIR =
  process.env.CLAUDE_PROJECTS_DIR || path.join(os.homedir(), '.claude', 'projects')

const HEAD_CHUNK = 128 * 1024
const TAIL_CHUNK = 160 * 1024
const MAX_HEAD_CHUNKS = 4
const PARSE_CONCURRENCY = 8

async function readRange(file, start, length) {
  let handle
  try {
    handle = await fs.open(file, 'r')
    const stat = await handle.stat()
    const size = Math.max(0, Math.min(length, stat.size - start))
    if (size === 0) return ''
    const buffer = Buffer.alloc(size)
    const { bytesRead } = await handle.read(buffer, 0, size, start)
    return buffer.toString('utf8', 0, bytesRead)
  } catch {
    return ''
  } finally {
    if (handle) await handle.close().catch(() => {})
  }
}

function linesOf(text, dropFirst = false) {
  const lines = splitLines(text)
  if (dropFirst && lines.length > 0) lines.shift()
  return lines
}

/**
 * The model and effort of the last answer in `lines`: the last main-thread
 * assistant entry that has a usable value for each. An entry without one (a
 * synthetic or error entry has no effort) is skipped for that value, not
 * counted as "none".
 */
export function lastAnswer(lines) {
  let model
  let effort
  for (const line of lines) {
    const entry = parseJsonLine(line)
    if (!entry || entry.type !== 'assistant' || entry.isSidechain === true) continue
    model = recordedModel(entry.message?.model) ?? model
    effort = recordedEffort(entry.effort) ?? effort
  }
  return { model, effort }
}

function scanHead(lines) {
  let cwd = ''
  let title = ''
  let fileOnly = false
  let fallback = ''
  let customTitle = ''
  let createdAt = null
  for (const line of lines) {
    const entry = parseJsonLine(line)
    if (!entry) continue
    if (!cwd && typeof entry.cwd === 'string' && entry.cwd) cwd = entry.cwd
    if (createdAt === null && typeof entry.timestamp === 'string') {
      const value = Date.parse(entry.timestamp)
      if (Number.isFinite(value)) createdAt = value
    }
    if (entry.type === 'custom-title') {
      if (typeof entry.customTitle === 'string' && entry.customTitle.trim()) {
        customTitle = cleanTitle(entry.customTitle)
      }
      continue
    }
  }

  const prompt = firstUserPrompt(lines)
  if (prompt) {
    title = prompt.text
    fileOnly = prompt.fileOnly
    fallback = prompt.fallback
    if (!cwd && prompt.cwd) cwd = prompt.cwd
    if (createdAt === null && prompt.timestamp) {
      const value = Date.parse(prompt.timestamp)
      if (Number.isFinite(value)) createdAt = value
    }
  }

  return {
    cwd, title, fileOnly, fallback, customTitle, createdAt,
    ...lastAnswer(lines),
    permissionMode: lastModeIn(lines),
  }
}

function scanTail(lines) {
  let costUsd = null
  let totalDuration = null
  let lastPrompt = ''
  let customTitle = ''
  let lastTimestamp = null

  for (const line of lines) {
    const entry = parseJsonLine(line)
    if (!entry) continue
    if (entry.type === 'cost-state') {
      const cost = numberValue(entry.totalCostUSD)
      // Cumulative; never let a $0 abort tail lower a known total.
      if (cost !== null) {
        costUsd = costUsd === null ? cost : Math.max(costUsd, cost)
      }
      const duration = numberValue(entry.totalDuration)
      if (duration !== null) totalDuration = duration
      continue
    }
    if (entry.type === 'last-prompt' && typeof entry.lastPrompt === 'string') {
      lastPrompt = entry.lastPrompt
      continue
    }
    if (entry.type === 'custom-title' && typeof entry.customTitle === 'string') {
      const value = cleanTitle(entry.customTitle)
      if (value) customTitle = value
      continue
    }
    if (typeof entry.timestamp === 'string') {
      const value = Date.parse(entry.timestamp)
      if (Number.isFinite(value)) lastTimestamp = value
    }
  }

  return { costUsd, totalDuration, lastPrompt, customTitle, lastTimestamp, ...lastAnswer(lines) }
}

function samePath(left, right) {
  const a = path.resolve(left)
  const b = path.resolve(right)
  return process.platform === 'win32'
    ? a.toLowerCase() === b.toLowerCase()
    : a === b
}

function isWithin(parent, child) {
  const relative = path.relative(parent, child)
  if (relative === '') return true
  return !relative.startsWith('..') && !path.isAbsolute(relative)
}

async function countAgents(dir) {
  try {
    const names = await fs.readdir(path.join(dir, 'subagents'))
    return names.filter((name) => name.endsWith('.meta.json')).length
  } catch {
    return 0
  }
}

async function listJsonlFiles(projectsDir) {
  let projectDirs = []
  try {
    projectDirs = await fs.readdir(projectsDir, { withFileTypes: true })
  } catch {
    return []
  }

  const files = []
  for (const project of projectDirs) {
    if (!project.isDirectory()) continue
    const projectPath = path.join(projectsDir, project.name)
    let names = []
    try {
      names = await fs.readdir(projectPath, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of names) {
      if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue
      if (entry.name.startsWith('agent-')) continue
      const id = entry.name.slice(0, -'.jsonl'.length)
      if (!id) continue
      files.push({ id, slug: project.name, filePath: path.join(projectPath, entry.name) })
    }
  }
  return files
}

export class SessionIndex {
  constructor(options = {}) {
    this.projectsDir = path.resolve(options.projectsDir || DEFAULT_PROJECTS_DIR)
    this.defaultCwd = path.resolve(options.defaultCwd || DEFAULT_CWD)
    this.cache = new Map()
    this.byId = new Map()
    this.scanPromise = null
    /**
     * The title written for a first prompt that had files and no text. The
     * transport sets this: it owns the attachment store.
     * @type {(sessionId: string) => Promise<string>}
     */
    this.fileTitle = async () => ''
  }

  isCurrent(cwd) {
    if (!cwd) return false
    return isWithin(this.defaultCwd, path.resolve(cwd))
  }

  async scan() {
    if (this.scanPromise) return this.scanPromise
    this.scanPromise = this.runScan().finally(() => {
      this.scanPromise = null
    })
    return this.scanPromise
  }

  async runScan() {
    const files = await listJsonlFiles(this.projectsDir)
    const nextCache = new Map()
    const nextById = new Map()

    let cursor = 0
    const workers = Array.from(
      { length: Math.min(PARSE_CONCURRENCY, Math.max(1, files.length)) },
      async () => {
        while (cursor < files.length) {
          const file = files[cursor]
          cursor += 1
          const meta = await this.readMeta(file, nextCache)
          if (!meta) continue
          const previous = nextById.get(meta.id)
          if (!previous || meta.updatedAt > previous.updatedAt) {
            nextById.set(meta.id, meta)
          }
        }
      },
    )
    await Promise.all(workers)

    this.cache = nextCache
    this.byId = nextById
    return Array.from(nextById.values())
  }

  async readMeta(file, nextCache) {
    let stat
    try {
      stat = await fs.stat(file.filePath)
    } catch {
      return null
    }

    const key = `${stat.mtimeMs}:${stat.size}`
    const cached = this.cache.get(file.filePath)
    if (cached && cached.key === key) {
      nextCache.set(file.filePath, cached)
      return {
        ...cached.meta,
        isCurrent: this.isCurrent(cached.meta.cwd),
      }
    }

    const headParts = []
    let headText = await readRange(file.filePath, 0, HEAD_CHUNK)
    headParts.push(headText)
    let head = scanHead(linesOf(headText))

    // Only a session whose first prompt has no text of its own asks for it.
    const fileTitle =
      head.fileOnly || !head.title ? await this.fileTitle(file.id).catch(() => '') : ''

    for (
      let index = 1;
      index < MAX_HEAD_CHUNKS && !head.title && !fileTitle && stat.size > HEAD_CHUNK * index;
      index += 1
    ) {
      const chunk = await readRange(file.filePath, HEAD_CHUNK * index, HEAD_CHUNK)
      if (!chunk) break
      headParts.push(chunk)
      head = scanHead(linesOf(headParts.join('')))
    }

    const tailText = await readRange(
      file.filePath,
      Math.max(0, stat.size - TAIL_CHUNK),
      TAIL_CHUNK,
    )
    const tail = scanTail(linesOf(tailText, stat.size > TAIL_CHUNK))

    const title =
      head.customTitle ||
      tail.customTitle ||
      fileTitle ||
      head.title ||
      head.fallback ||
      UNTITLED_SESSION_TITLE
    const cwd = head.cwd || ''
    const createdAt = head.createdAt ?? stat.birthtimeMs ?? stat.mtimeMs
    const updatedAt = Math.max(
      stat.mtimeMs,
      tail.lastTimestamp ?? 0,
    )
    const agents = await countAgents(file.filePath.replace(/\.jsonl$/, ''))

    const meta = {
      id: file.id,
      title,
      cwd,
      project: cwd ? path.basename(cwd) : file.slug,
      slug: file.slug,
      createdAt,
      updatedAt,
      costUsd: tail.costUsd,
      totalDuration: tail.totalDuration,
      agents,
      // The last answer: the tail window first, else what the head window saw.
      model: tail.model ?? head.model ?? null,
      effort: tail.effort ?? head.effort ?? null,
      // Of the last prompt, wherever it is; the head only when a read failed.
      permissionMode: (await lastPromptMode(file.filePath, stat.size)) ?? head.permissionMode,
      isCurrent: this.isCurrent(cwd),
      filePath: file.filePath,
    }

    nextCache.set(file.filePath, { key, meta })
    return meta
  }

  async get(id) {
    if (!id || typeof id !== 'string') return null
    await this.scan()
    return this.byId.get(id) ?? null
  }
}
