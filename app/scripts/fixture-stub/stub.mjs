// Stand-in for the Claude CLI used by serve-fixture.mjs. It never starts a model.
//
// Invoked through CLAUDE_BIN (a launcher built by serve-fixture.mjs). Every
// invocation appends one JSON line {t, pid, cwd, args} to the log file named by
// SKEIN_FIXTURE_STUB_LOG, then behaves by argument shape:
//   --version                         prints a fixed version and exits
//   -p /model ... (no --input-format) model-catalog probe: init + canned text
//   --input-format stream-json        idle session: init, control replies,
//                                     one canned result per user message, exits
//                                     when stdin closes
//
// A running stub answers the control requests the real CLI answers (shapes
// measured on CLI 2.1.327):
//   get_settings         { applied: { model, effort, advisor } } (no mode)
//   set_model            { model } (full id for an alias); an unknown name is
//                        error_code not_found, an empty one catalog_unknown
//   set_permission_mode  { mode }, plus a system/status event with
//                        permissionMode when the mode really changed. An
//                        unknown mode is invalid_mode; bypassPermissions is
//                        bypass_not_launched unless the process was started
//                        with --permission-mode bypassPermissions
//   apply_flag_settings  { effortLevel } changes the effort (null clears it)
// A user message containing `[stub:mode <mode>]` makes the stub change its own
// mode, as the CLI does when a plan is accepted.
//
// Two more markers give a test the order of a real stop:
//   [stub:hold]        the turn stays open: no answer and no result until an
//                      interrupt arrives or stdin closes. After stdin closed the
//                      stub still answers and ends the turn (HOLD_DELAY_MS
//                      later), and exits after the same time again.
//   [stub:ignore-end]  from this message on the process does not exit when stdin
//                      closes; somebody has to kill it. It gives up by itself
//                      after GIVE_UP_MS, so a failed test leaves nothing behind.
// Both can stand in one message. One held turn at a time: a further message is
// answered at once.
import fs from 'node:fs'
import readline from 'node:readline'

import { STUB_VERSION } from './version.mjs'
const DEFAULT_MODEL = 'claude-sonnet-5-5'
const CONTEXT_WINDOW = 200000
// Well inside the two seconds the server waits after it closed stdin, and long
// enough for the page to have the answer to its stop first.
const HOLD_DELAY_MS = 400
const GIVE_UP_MS = 30_000
const MODES = ['acceptEdits', 'auto', 'bypassPermissions', 'default', 'dontAsk', 'plan']
const ALIASES = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-5',
  opus: 'claude-opus-5-5',
}

const args = process.argv.slice(2)

const logFile = process.env.SKEIN_FIXTURE_STUB_LOG
if (logFile) {
  try {
    fs.appendFileSync(
      logFile,
      `${JSON.stringify({ t: new Date().toISOString(), pid: process.pid, cwd: process.cwd(), args })}\n`,
    )
  } catch {
    // The log is diagnostic; a failed append must not change behaviour.
  }
}

function flag(name) {
  const index = args.indexOf(name)
  return index >= 0 && index + 1 < args.length ? args[index + 1] : ''
}

function emit(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`)
}

let counter = 0
const uuid = () => {
  counter += 1
  return `00000000-0000-4000-8000-${String(process.pid % 1000).padStart(3, '0')}${String(counter).padStart(9, '0')}`
}

if (args[0] === '--version') {
  process.stdout.write(`${STUB_VERSION}\n`)
  process.exit(0)
}

if (!args.includes('--input-format')) {
  // Catalog probe: `-p /model --output-format stream-json ... [--model alias]`
  const alias = flag('--model')
  const model = alias ? `claude-stub-${alias.replace(/[^a-z0-9]+/gi, '-')}` : DEFAULT_MODEL
  const text = alias
    ? `Current model: \`${alias} (stub)\``
    : 'Current model: `Default (stub)`. Available: best, opus, sonnet, haiku, opusplan, sonnet[1m], opus[1m].'
  const sessionId = uuid()
  emit({ type: 'system', subtype: 'init', cwd: process.cwd(), session_id: sessionId, model, tools: [], mcp_servers: [], uuid: uuid() })
  emit({
    type: 'assistant',
    message: { id: 'msg_stub_probe', type: 'message', role: 'assistant', model, content: [{ type: 'text', text }], stop_reason: 'end_turn' },
    parent_tool_use_id: null,
    session_id: sessionId,
    uuid: uuid(),
  })
  emit({ type: 'result', subtype: 'success', is_error: false, result: text, total_cost_usd: 0, duration_ms: 1, num_turns: 1, session_id: sessionId, uuid: uuid() })
  process.exit(0)
}

// ---- idle session ----
const sessionId = flag('--resume') || flag('--session-id') || uuid()
const resolveModel = (name) => ALIASES[name] ?? (name.startsWith('claude-') ? name : null)
let model = resolveModel(flag('--model')) ?? (flag('--model') || DEFAULT_MODEL)
const startedWithBypass = flag('--permission-mode') === 'bypassPermissions'
let mode = flag('--permission-mode') || 'default'
let effort = flag('--effort') || null
let turns = 0
/** Ends the turn that `[stub:hold]` keeps open; null when none is. */
let endHeldTurn = null
let ignoresEnd = false

emit({
  type: 'system',
  subtype: 'init',
  cwd: process.cwd(),
  session_id: sessionId,
  tools: ['Bash', 'Edit', 'Glob', 'Grep', 'Read', 'Write', 'Task'],
  mcp_servers: [],
  model,
  permissionMode: mode,
  apiKeySource: 'none',
  claude_code_version: STUB_VERSION,
  output_style: 'default',
  uuid: uuid(),
})

function respond(requestId, payload) {
  emit({ type: 'control_response', response: { subtype: 'success', request_id: requestId, response: payload } })
}

function refuse(requestId, error, errorCode) {
  emit({ type: 'control_response', response: { subtype: 'error', request_id: requestId, error, error_code: errorCode, model } })
}

function changeMode(next) {
  if (next === mode) return
  mode = next
  emit({ type: 'system', subtype: 'status', status: null, permissionMode: mode, uuid: uuid(), session_id: sessionId })
}

function handleControl(message) {
  const request = message.request ?? {}
  const requestId = message.request_id
  switch (request.subtype) {
    case 'get_settings':
      respond(requestId, { applied: { model, effort, advisor: null } })
      break
    case 'set_model': {
      // Like the CLI: no model at all resets to the default model.
      const name = request.model === undefined ? DEFAULT_MODEL : request.model
      const resolved = typeof name === 'string' && name ? resolveModel(name) : null
      if (resolved) {
        model = resolved
        respond(requestId, { model })
      } else if (name === '') {
        refuse(requestId, 'Model "(unrecognized model name)" is not a recognized model id. Run /model to see available models.', 'catalog_unknown')
      } else {
        refuse(requestId, `Model '${String(name)}' not found`, 'not_found')
      }
      break
    }
    case 'set_permission_mode':
      if (!MODES.includes(request.mode)) {
        refuse(requestId, `Cannot set permission mode: must be one of ${MODES.join(', ')}`, 'invalid_mode')
      } else if (request.mode === 'bypassPermissions' && !startedWithBypass) {
        refuse(requestId, 'Cannot set permission mode to bypassPermissions because the session was not launched with --dangerously-skip-permissions', 'bypass_not_launched')
      } else {
        respond(requestId, { mode: request.mode })
        changeMode(request.mode)
      }
      break
    case 'apply_flag_settings':
      if (request.settings && 'effortLevel' in request.settings) {
        effort = request.settings.effortLevel ?? null
      }
      respond(requestId, {})
      break
    case 'interrupt':
      respond(requestId, {})
      endHeldTurn?.()
      break
    default:
      // initialize, stop_task and anything newer: empty success.
      respond(requestId, {})
  }
}

function handleUser(message) {
  turns += 1
  const content = message.message?.content
  const text = Array.isArray(content)
    ? content.filter((b) => b?.type === 'text').map((b) => b.text).join(' ')
    : String(content ?? '')
  const selfMode = /\[stub:mode (\w+)\]/.exec(text)?.[1]
  if (selfMode && MODES.includes(selfMode)) changeMode(selfMode)
  if (text.includes('[stub:ignore-end]')) ignoresEnd = true
  emit({ type: 'system', subtype: 'status', status: 'requesting', session_id: sessionId, uuid: uuid() })
  const turn = turns
  if (!text.includes('[stub:hold]')) return answer(turn, text)
  endHeldTurn = () => {
    endHeldTurn = null
    answer(turn, text)
  }
}

/** The canned reply and the result that ends the turn. */
function answer(turn, text) {
  const reply = `Stub reply ${turn}: no model is running. You said: ${text.slice(0, 80)}`
  emit({
    type: 'assistant',
    message: {
      id: `msg_stub_${turn}`,
      type: 'message',
      role: 'assistant',
      model,
      content: [{ type: 'text', text: reply }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 10, output_tokens: 12, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    },
    parent_tool_use_id: null,
    session_id: sessionId,
    uuid: uuid(),
  })
  emit({
    type: 'result',
    subtype: 'success',
    is_error: false,
    result: reply,
    stop_reason: 'end_turn',
    duration_ms: 5,
    num_turns: turn,
    total_cost_usd: 0,
    usage: { input_tokens: 10, output_tokens: 12 },
    modelUsage: { [model]: { inputTokens: 10, outputTokens: 12, costUSD: 0, contextWindow: CONTEXT_WINDOW } },
    session_id: sessionId,
    uuid: uuid(),
  })
}

const reader = readline.createInterface({ input: process.stdin })
reader.on('line', (line) => {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return
  }
  if (message?.type === 'control_request') handleControl(message)
  else if (message?.type === 'user') handleUser(message)
})

function inputEnded() {
  const exit = () => {
    if (!ignoresEnd) process.exit(0)
  }
  if (ignoresEnd) setTimeout(() => process.exit(0), GIVE_UP_MS)
  if (!endHeldTurn) return exit()
  setTimeout(() => {
    endHeldTurn?.()
    setTimeout(exit, HOLD_DELAY_MS)
  }, HOLD_DELAY_MS)
}
reader.on('close', inputEnded)
process.stdin.on('error', () => process.exit(0))
