// Reconstruct a replay-shaped event list from an on-disk Claude Code session.
//
// Top-level `user`/`assistant` entries are transcript, plus the CLI's
// `system/compact_boundary` marker: the app draws the compaction seam from it,
// so it must survive a reload in transcript order. Every other system entry in
// the main JSONL is internal bookkeeping. Subagents live in
// `<session-id>/subagents/agent-<id>.jsonl` with a sibling `.meta.json`; the
// meta.toolUseId joins the child to the Task/Agent tool_use in the parent.
import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { attachmentsRoot, realRoot } from './attachment-root.mjs'
import { contextWindowForModel } from './context-windows.mjs'
import { allTextOf } from './content-text.mjs'
import { samePrompt } from '../shared/history-key.mjs'
import { parseJsonLine } from './json-lines.mjs'
import { numberValue } from './values.mjs'
import {
  MAX_INLINE_PREVIEW_BASE64,
  RASTER_REPLAY_MIME_RE,
  base64Bytes,
  mimeForName,
  parseAttachmentNote,
  replayName,
} from '../shared/attachments.mjs'

export const MAX_IMPORTED_EVENTS = 20000

const USAGE_RE =
  /<usage>\s*subagent_tokens:\s*(\d+)\s*tool_uses:\s*(\d+)\s*duration_ms:\s*(\d+)\s*<\/usage>/

async function forEachLine(file, callback) {
  let stream
  try {
    stream = createReadStream(file, { encoding: 'utf8' })
    const reader = readline.createInterface({ input: stream, crlfDelay: Infinity })
    for await (const line of reader) {
      callback(line)
    }
  } catch {
    // A missing or mid-write file contributes whatever lines were readable.
  } finally {
    stream?.destroy()
  }
}

function toolResultText(block) {
  const content = block?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .map((item) => {
      if (item && item.type === 'text' && typeof item.text === 'string') return item.text
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

// --- Attachments ---------------------------------------------------------
//
// A CLI user entry may carry the prompt text plus inline image/document
// blocks and app-generated `[Attached file: <name> at <path>]` notes. The
// transcript wants one prompt entry, so normalize the blocks into
// `skein_attachments` and keep only prompt text/tool_result blocks in
// `message.content`. This is also what makes the local echo dedupe work:
// mergeHistory's text key no longer sees the attachment note.

function attachmentNote(text, id) {
  const parsed = parseAttachmentNote(text)
  if (!parsed) return null
  const { name, path: filePath } = parsed
  if (!name || !filePath) return null
  const byName = mimeForName(name)
  return {
    id: `${id}-note`,
    kind: 'document',
    mime: byName !== 'application/octet-stream' ? byName : mimeForName(filePath),
    name,
    size: null,
    path: filePath,
  }
}

function imageAttachment(block, id, ordinal) {
  const source = block?.source
  if (
    !source ||
    typeof source !== 'object' ||
    source.type !== 'base64' ||
    typeof source.data !== 'string' ||
    !source.data
  ) {
    return null
  }
  const media =
    typeof source.media_type === 'string' ? source.media_type.toLowerCase() : 'image/png'
  if (!RASTER_REPLAY_MIME_RE.test(media)) return null
  return {
    id: `${id}-image`,
    kind: 'image',
    mime: media,
    name: replayName('image', ordinal, media),
    size: base64Bytes(source.data),
    ...(source.data.length <= MAX_INLINE_PREVIEW_BASE64
      ? { inlineBase64: source.data }
      : {}),
  }
}

function documentAttachment(block, id, ordinal) {
  const source = block?.source
  if (!source || typeof source !== 'object') return null
  const media =
    typeof source.media_type === 'string' && source.media_type
      ? source.media_type
      : 'application/octet-stream'
  const name = replayName('document', ordinal, media)
  if (source.type === 'base64' && typeof source.data === 'string') {
    return {
      id: `${id}-document`,
      kind: 'document',
      mime: media,
      name,
      size: base64Bytes(source.data),
      ...(source.data.length <= MAX_INLINE_PREVIEW_BASE64
        ? { inlineBase64: source.data }
        : {}),
    }
  }
  if (source.type === 'text' && typeof source.data === 'string') {
    return {
      id: `${id}-document`,
      kind: 'document',
      mime: media,
      name,
      size: Buffer.byteLength(source.data, 'utf8'),
    }
  }
  if (source.type === 'url' && typeof source.url === 'string') {
    const base = source.url.split(/[?#]/)[0]?.split('/').pop() ?? ''
    return {
      id: `${id}-document`,
      kind: 'document',
      mime: media,
      name: base || name,
      size: null,
    }
  }
  return null
}

function splitUserAttachments(entry) {
  const content = entry?.message?.content
  if (!Array.isArray(content)) {
    return {
      entry,
      attachments: [],
      hasPromptText: Boolean(userText(entry).trim()),
      hasToolResult: false,
    }
  }

  // Tool results can contain screenshots; those belong to the tool row, not
  // to the user's prompt. Leave them untouched.
  if (content.some((block) => block && block.type === 'tool_result')) {
    return {
      entry,
      attachments: [],
      hasPromptText: Boolean(userText(entry).trim()),
      hasToolResult: true,
    }
  }

  const prefix =
    typeof entry.uuid === 'string' && entry.uuid ? entry.uuid : 'event'
  const kept = []
  const attachments = []
  let hasPromptText = false
  let imageOrdinal = 0
  let documentOrdinal = 0

  for (let index = 0; index < content.length; index += 1) {
    const block = content[index]
    if (!block || typeof block !== 'object') {
      kept.push(block)
      continue
    }

    if (block.type === 'text') {
      const text = typeof block.text === 'string' ? block.text : ''
      const note = attachmentNote(text, `${prefix}-${index}`)
      if (note) {
        attachments.push(note)
        continue
      }
      if (text.trim()) hasPromptText = true
      kept.push(block)
      continue
    }

    if (block.type === 'image') {
      const attachment = imageAttachment(
        block,
        `${prefix}-${index}`,
        imageOrdinal,
      )
      imageOrdinal += 1
      if (attachment) {
        attachments.push(attachment)
        continue
      }
      kept.push(block)
      continue
    }

    if (block.type === 'document') {
      const attachment = documentAttachment(
        block,
        `${prefix}-${index}`,
        documentOrdinal,
      )
      documentOrdinal += 1
      if (attachment) {
        attachments.push(attachment)
        continue
      }
      kept.push(block)
      continue
    }

    kept.push(block)
  }

  if (attachments.length === 0) {
    return { entry, attachments, hasPromptText, hasToolResult: false }
  }

  return {
    entry: {
      ...entry,
      message: { ...entry.message, content: kept },
      skein_attachments: attachments,
    },
    attachments,
    hasPromptText,
    hasToolResult: false,
  }
}

function userText(entry) {
  const message = entry?.message
  if (!message) return ''
  if (typeof message.content === 'string') return message.content
  return allTextOf(message.content)
}

function assistantText(entry) {
  return allTextOf(entry?.message?.content)
}

function timestampOf(entry) {
  if (typeof entry?.timestamp === 'string') {
    const value = Date.parse(entry.timestamp)
    if (Number.isFinite(value)) return value
  }
  return null
}

function normalizeMainEvent(entry) {
  return {
    ...entry,
    parent_tool_use_id: null,
  }
}

// The CLI stores an image coordinate-mapping note as a synthetic `user` entry
// immediately after the Read that returned the image. It is not a prompt: the
// image itself is the tool result and renders from its preview. Anchored so an
// ordinary prompt that merely starts with `[Image:` is kept.
const IMAGE_COORDINATE_NOTE_RE =
  /^\[Image: original \d+x\d+, displayed at \d+x\d+\. Multiply coordinates by \d+(?:\.\d+)? to map to original image\.\]$/

function isInternalUserText(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return (
    !text ||
    text.startsWith('<system-reminder>') ||
    text.startsWith('<local-command-caveat>') ||
    text.startsWith('Caveat:') ||
    text.startsWith('[Request interrupted') ||
    IMAGE_COORDINATE_NOTE_RE.test(text)
  )
}

/** Drop harness reminders that the CLI stores as `user` entries. */
function sanitizeMainUser(entry) {
  if (entry.type !== 'user') return entry
  const content = entry.message?.content
  if (typeof content === 'string') {
    return isInternalUserText(content) ? null : entry
  }
  if (!Array.isArray(content)) return entry
  const kept = content.filter(
    (block) => !(block && block.type === 'text' && isInternalUserText(block.text)),
  )
  if (kept.length === 0) return null
  if (kept.length === content.length) return entry
  return {
    ...entry,
    message: { ...entry.message, content: kept },
  }
}

async function readMain(file) {
  const events = []
  const usageByToolUseId = new Map()
  let firstTimestamp = null
  let lastTimestamp = null
  let userPrompts = 0
  let lastEventWasPrompt = false

  await forEachLine(file, (line) => {
    const entry = parseJsonLine(line)
    if (!entry) return
    const isCompactBoundary =
      entry.type === 'system' && entry.subtype === 'compact_boundary'
    if (entry.type !== 'user' && entry.type !== 'assistant' && !isCompactBoundary) {
      return
    }
    if (entry.isSidechain === true) return
    if (entry.isMeta === true) return

    const timestamp = timestampOf(entry)
    if (timestamp !== null) {
      if (firstTimestamp === null) firstTimestamp = timestamp
      lastTimestamp = timestamp
    }

    if (entry.type === 'user' && Array.isArray(entry.message?.content)) {
      for (const block of entry.message.content) {
        if (!block || block.type !== 'tool_result') continue
        const toolUseId = typeof block.tool_use_id === 'string' ? block.tool_use_id : ''
        if (!toolUseId) continue
        const match = toolResultText(block).match(USAGE_RE)
        if (match) {
          usageByToolUseId.set(toolUseId, {
            total_tokens: Number(match[1]),
            tool_uses: Number(match[2]),
            duration_ms: Number(match[3]),
          })
        }
      }
    }

    const normalized = sanitizeMainUser(entry)
    if (!normalized) return

    const prepared =
      normalized.type === 'user'
        ? splitUserAttachments(normalized)
        : {
            entry: normalized,
            attachments: [],
            hasPromptText: false,
            hasToolResult: false,
          }

    const isPrompt =
      prepared.entry.type === 'user' &&
      !prepared.hasToolResult &&
      (prepared.hasPromptText || prepared.attachments.length > 0)

    // A separate attachment-only frame right after its prompt, with the same
    // promptId (or none on both), belongs to it; a new turn or prompt does not.
    if (
      isPrompt &&
      !prepared.hasPromptText &&
      prepared.attachments.length > 0 &&
      lastEventWasPrompt &&
      events.length > 0 &&
      events[events.length - 1].event.type === 'user' &&
      samePrompt(events[events.length - 1].event, prepared.entry)
    ) {
      const previous = events[events.length - 1]
      const existing = Array.isArray(previous.event.skein_attachments)
        ? previous.event.skein_attachments
        : []
      previous.event = {
        ...previous.event,
        skein_attachments: [...existing, ...prepared.attachments],
      }
      if (timestamp !== null) {
        previous.timestamp =
          previous.timestamp === null
            ? timestamp
            : Math.max(previous.timestamp, timestamp)
      }
      return
    }

    if (isPrompt) userPrompts += 1
    events.push({
      timestamp,
      seq: events.length,
      event: normalizeMainEvent(prepared.entry),
    })
    lastEventWasPrompt = isPrompt
  })

  return { events, usageByToolUseId, firstTimestamp, lastTimestamp, userPrompts }
}

/**
 * A generic-file note stores the display name and absolute path, but not the
 * byte size. The file usually still exists in the attachment store;
 * stat it so the reloaded chip can show a size. Only paths inside the app's
 * attachment root are touched; missing files stay null.
 */
function isStagedAttachmentPath(value) {
  if (typeof value !== 'string' || !value) return false
  const relative = path.relative(realRoot(attachmentsRoot()), path.resolve(value))
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
}

async function fillAttachmentSizes(events) {
  for (const item of events) {
    const attachments = item.event?.skein_attachments
    if (!Array.isArray(attachments)) continue
    for (const attachment of attachments) {
      if (
        attachment?.kind !== 'document' ||
        attachment.size !== null ||
        !isStagedAttachmentPath(attachment.path)
      ) {
        continue
      }
      try {
        const stat = await fs.stat(attachment.path)
        if (stat.isFile()) attachment.size = stat.size
      } catch {
        // The file may be gone (30 days unused); keep the name and type.
      }
    }
  }
}

async function readChild(file, toolUseId, sessionId) {
  const events = []
  let firstTimestamp = null
  let lastTimestamp = null
  let prompt = ''
  let summary = ''

  await forEachLine(file, (line) => {
    const entry = parseJsonLine(line)
    if (!entry) return
    if (entry.type !== 'user' && entry.type !== 'assistant') return

    const timestamp = timestampOf(entry)
    if (timestamp !== null) {
      if (firstTimestamp === null) firstTimestamp = timestamp
      lastTimestamp = timestamp
    }

    // Children carry the same harness notes as main, including the CLI's
    // image coordinate annotation. Sanitize before prompt/summary/event so a
    // note never becomes the branch prompt or a visible user block.
    const normalized = sanitizeMainUser(entry)
    if (!normalized) return

    if (!prompt && normalized.type === 'user') {
      const text = userText(normalized).trim()
      if (text) prompt = text
    }
    if (normalized.type === 'assistant') {
      const text = assistantText(normalized).trim()
      if (text) summary = text
    }

    events.push({
      timestamp,
      seq: events.length,
      event: {
        ...normalized,
        parent_tool_use_id: toolUseId,
        session_id: sessionId,
      },
    })
  })

  return { events, firstTimestamp, lastTimestamp, prompt, summary }
}

async function readAgentMetas(sessionDir) {
  const subagentsDir = path.join(sessionDir, 'subagents')
  let names = []
  try {
    names = await fs.readdir(subagentsDir)
  } catch {
    return []
  }

  const metas = []
  for (const name of names) {
    if (!name.startsWith('agent-') || !name.endsWith('.meta.json')) continue
    const agentId = name.slice('agent-'.length, -'.meta.json'.length)
    if (!agentId) continue
    try {
      const text = await fs.readFile(path.join(subagentsDir, name), 'utf8')
      const meta = JSON.parse(text)
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) continue
      if (typeof meta.toolUseId !== 'string' || !meta.toolUseId) continue
      metas.push({ agentId, meta, childPath: path.join(subagentsDir, `agent-${agentId}.jsonl`) })
    } catch {
      // Skip a malformed or half-written meta.
    }
  }
  return metas
}

function syntheticUuid(kind, agentId) {
  return `imported-${kind}-${agentId}`
}

/**
 * Model id of the last main-thread assistant message. Child/sidechain rows,
 * synthetic messages and advisor/compaction iterations never supply a model:
 * the window belongs to the thread whose context ring is drawn.
 */
function lastMainAssistantModel(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]?.event
    if (!event || event.type !== 'assistant') continue
    if (event.parent_tool_use_id) continue
    if (event.isSidechain === true) continue
    if (event.isApiErrorMessage === true) continue
    if (
      typeof event.madeBy === 'string' &&
      event.madeBy &&
      event.madeBy !== 'model'
    ) {
      continue
    }
    const model = event.message?.model
    if (typeof model !== 'string') continue
    const clean = model.trim()
    if (!clean || clean === '<synthetic>') continue
    return clean
  }
  return null
}

function normalizeUsage(value) {
  if (!value || typeof value !== 'object') return null
  const total = numberValue(value.total_tokens)
  const tools = numberValue(value.tool_uses)
  const duration = numberValue(value.duration_ms)
  if (total === null && tools === null && duration === null) return null
  return {
    ...(total !== null ? { total_tokens: total } : {}),
    ...(tools !== null ? { tool_uses: tools } : {}),
    ...(duration !== null ? { duration_ms: duration } : {}),
  }
}

/**
 * @param {object} entry index metadata (must include filePath)
 * @param {{maxEvents?: number, contextWindowCacheFile?: string, cliVersion?: string}} options
 */
export async function loadSession(entry, options = {}) {
  const maxEvents = options.maxEvents ?? MAX_IMPORTED_EVENTS
  if (!entry || !entry.filePath) {
    return { events: [], truncated: false, dropped: 0, eventCount: 0 }
  }

  const main = await readMain(entry.filePath)
  await fillAttachmentSizes(main.events)
  const combined = [...main.events]
  const sessionDir = entry.filePath.replace(/\.jsonl$/, '')
  const metas = await readAgentMetas(sessionDir)

  for (const { agentId, meta, childPath } of metas) {
    const toolUseId = meta.toolUseId
    if (!toolUseId) continue
    const child = await readChild(childPath, toolUseId, entry.id)
    const startTime = child.firstTimestamp ?? main.lastTimestamp ?? entry.updatedAt
    const endTime = child.lastTimestamp ?? startTime
    const description =
      typeof meta.description === 'string' && meta.description.trim()
        ? meta.description
        : child.prompt.slice(0, 120) || 'Untitled agent'

    combined.push({
      timestamp: startTime,
      rank: 0,
      seq: combined.length,
      event: {
        type: 'system',
        subtype: 'task_started',
        uuid: syntheticUuid('task-start', agentId),
        session_id: entry.id,
        task_id: agentId,
        tool_use_id: toolUseId,
        description,
        subagent_type:
          typeof meta.agentType === 'string' && meta.agentType ? meta.agentType : 'agent',
        spawn_depth: numberValue(meta.spawnDepth) ?? 1,
        prompt: child.prompt,
        is_backgrounded: meta.requestShape === 'background',
        task_type: 'local_agent',
        timestamp: new Date(startTime).toISOString(),
      },
    })

    for (const item of child.events) {
      combined.push({ ...item, rank: 1 })
    }

    const usage = normalizeUsage(main.usageByToolUseId.get(toolUseId))
    combined.push({
      timestamp: endTime + 1,
      rank: 2,
      seq: combined.length,
      event: {
        type: 'system',
        subtype: 'task_notification',
        uuid: syntheticUuid('task-notification', agentId),
        session_id: entry.id,
        task_id: agentId,
        tool_use_id: toolUseId,
        status: 'completed',
        summary: child.summary,
        summary_is_report: true,
        ...(usage ? { usage } : {}),
        timestamp: new Date(endTime + 1).toISOString(),
      },
    })
  }

  combined.sort((left, right) => {
    const a = left.timestamp ?? Number.MAX_SAFE_INTEGER
    const b = right.timestamp ?? Number.MAX_SAFE_INTEGER
    if (a !== b) return a - b
    const rankA = left.rank ?? 1
    const rankB = right.rank ?? 1
    if (rankA !== rankB) return rankA - rankB
    return left.seq - right.seq
  })

  const first = combined.find((item) => item.timestamp !== null)?.timestamp ?? 0
  const last = combined.reduce(
    (latest, item) => (item.timestamp !== null ? Math.max(latest, item.timestamp) : latest),
    first,
  )

  const resultEvent = {
    type: 'result',
    subtype: 'success',
    uuid: `imported-result-${entry.id}`,
    session_id: entry.id,
    total_cost_usd: numberValue(entry.costUsd),
    duration_ms: numberValue(entry.totalDuration),
    num_turns: main.userPrompts || null,
    is_error: false,
    timestamp: new Date(last + 1).toISOString(),
  }

  // The JSONL cost-state has tokens and cost only; the live result carried the
  // window. Stamp it back only when this CLI version harvested this exact
  // model. Unknown stays unknown: no guessed window and no tokens.
  const replayModel = lastMainAssistantModel(main.events)
  if (replayModel) {
    let contextWindow = null
    try {
      contextWindow = await contextWindowForModel(replayModel, {
        cacheFile: options.contextWindowCacheFile,
        cliVersion: options.cliVersion,
      })
    } catch {
      contextWindow = null
    }
    if (contextWindow !== null) {
      resultEvent.modelUsage = {
        ...(resultEvent.modelUsage ?? {}),
        [replayModel]: {
          ...(resultEvent.modelUsage?.[replayModel] ?? {}),
          contextWindow,
        },
      }
    }
  }

  let dropped = 0
  let kept = combined
  if (combined.length + 1 > maxEvents) {
    const room = Math.max(0, maxEvents - 1)
    dropped = combined.length - room
    kept = combined.slice(combined.length - room)
  }

  const events = kept.map((item) => ({
    t: Math.max(0, (item.timestamp ?? first) - first),
    event: item.event,
  }))

  events.push({
    t: Math.max(0, last + 1 - first),
    event: resultEvent,
  })

  return {
    events,
    truncated: dropped > 0,
    dropped,
    eventCount: events.length,
  }
}
