// What a client may ask for as model, effort and permission mode (W2.21):
// the values sent with a message or a new session, the body of a settings
// change, and which values the next process start uses.
import { LiveError } from './live-error.mjs'
import { EFFORT_LEVELS, isEffortLevel } from '../shared/effort.mjs'
import {
  DEFAULT_PERMISSION_MODE,
  PERMISSION_MODES,
  isBypassMode,
  isPermissionMode,
  startModeFromRecord,
} from '../shared/permissions.mjs'

const MAX_MODEL_NAME = 200

/** @param {string} message @param {string} code */
const bad = (message, code) => new LiveError(message, 400, { code })

/** @param {unknown} value A model name: a non-empty string of sane length. */
function checkModel(value) {
  if (typeof value !== 'string') throw bad('The model must be a string.', 'invalid_model')
  const name = value.trim()
  if (!name) throw bad('The model must not be empty.', 'invalid_model')
  if (name.length > MAX_MODEL_NAME) throw bad('Model name is too long.', 'invalid_model')
  return name
}

/** @param {unknown} value */
function checkEffort(value) {
  if (!isEffortLevel(value)) {
    throw bad(`Unsupported effort level "${String(value)}". Use ${EFFORT_LEVELS.join(', ')}.`, 'invalid_effort')
  }
  return value
}

/** @param {unknown} value A mode Skein offers; the CLI's other modes are not chosen here. */
function checkMode(value) {
  if (!isPermissionMode(value)) {
    throw bad(
      `Unsupported permission mode "${String(value)}". Use ${PERMISSION_MODES.join(', ')}.`,
      'invalid_permission_mode',
    )
  }
  return value
}

/**
 * The settings a start may carry: sent with a message or a new session. A value
 * that is null, undefined or blank is "not chosen"; any other bad value is a
 * 400, also when the process already runs and the value will be ignored.
 * @param {{ model?: unknown, effort?: unknown, permissionMode?: unknown }} [input]
 * @returns {{ model?: string, effort?: string, permissionMode?: string }}
 */
export function checkStartSettings(input = {}) {
  const chosen = (/** @type {unknown} */ value) =>
    value != null && !(typeof value === 'string' && !value.trim())
  return {
    ...(chosen(input.model) ? { model: checkModel(input.model) } : {}),
    ...(chosen(input.effort) ? { effort: checkEffort(String(input.effort).trim()) } : {}),
    ...(chosen(input.permissionMode)
      ? { permissionMode: checkMode(typeof input.permissionMode === 'string' ? input.permissionMode.trim() : input.permissionMode) }
      : {}),
  }
}

/**
 * The body of a settings change. A key that is left out stays unchanged;
 * `effort: null` clears the effort (so left out and null differ). Model and
 * permission mode have no "clear". An empty change is a 400.
 * @param {Record<string, unknown>} body
 * @returns {{ model?: string, permissionMode?: string, effort?: string | null }}
 */
export function parseSettingsChange(body) {
  const sent = (/** @type {string} */ key) => body[key] !== undefined
  if (!sent('model') && !sent('effort') && !sent('permissionMode')) {
    throw bad('Send at least one of model, effort or permissionMode.', 'empty_change')
  }
  return {
    ...(sent('model') ? { model: checkModel(body.model) } : {}),
    ...(sent('permissionMode') ? { permissionMode: checkMode(body.permissionMode) } : {}),
    ...(sent('effort') ? { effort: body.effort === null ? null : checkEffort(body.effort) } : {}),
  }
}

/**
 * Bypass is chosen only when a process starts (decision 69). On a running
 * process it is refused, also when that process was started with it.
 * @param {{ permissionMode?: string }} change
 */
export function refuseBypassWhileRunning(change) {
  if (isBypassMode(change.permissionMode)) {
    throw new LiveError(
      'Bypass permissions can only be chosen when a session starts. This session is already running: stop it, then send your next message with bypass chosen, or pick another mode.',
      409,
      { code: 'bypass_only_at_start' },
    )
  }
}

/**
 * A model name read from a transcript: the same check a send's model goes
 * through. Anything that fails it, and the placeholder Claude Code writes for
 * answers it made up itself (`<synthetic>`), counts as not recorded.
 * @param {unknown} value
 * @returns {string | undefined}
 */
export function recordedModel(value) {
  try {
    const name = checkModel(value)
    return name.startsWith('<') ? undefined : name
  } catch {
    return undefined
  }
}

/**
 * An effort read from a transcript: one of the levels Skein knows, else not
 * recorded.
 * @param {unknown} value
 * @returns {import('../shared/effort.mjs').EffortLevel | undefined}
 */
export function recordedEffort(value) {
  return isEffortLevel(value) ? value : undefined
}

/**
 * The model, effort and mode for the next process start. Each is, in this
 * order: what the send names; what the last process of this session applied in
 * this run of Skein (it stays after the process ended); what the transcript
 * records for the last answer (model, effort) or the last prompt (mode);
 * nothing, so the CLI's own default (no `--model`, no `--effort`). A recorded
 * mode the CLI does not know falls back to the strictest one, and nothing
 * recorded at all gives Skein's default mode.
 * @param {{ model?: string, effort?: string, permissionMode?: string }} chosen
 * @param {{ model?: string | null, effort?: string | null, permissionMode?: string | null }} last
 * @param {{ model?: unknown, effort?: unknown, permissionMode?: unknown }} recorded
 * @returns {{ model: string | undefined, effort: string | undefined, permissionMode: string }}
 */
export function resolveStartSettings(chosen, last, recorded) {
  const known = last.permissionMode ?? recorded.permissionMode
  return {
    model: chosen.model ?? (last.model || recordedModel(recorded.model)),
    effort: chosen.effort ?? (last.effort || recordedEffort(recorded.effort)),
    permissionMode:
      chosen.permissionMode ??
      (known == null || known === '' ? DEFAULT_PERMISSION_MODE : startModeFromRecord(known)),
  }
}

/**
 * The applied values a session reports, for the list.
 * @param {{ model?: string | null, effort?: string | null, permissionMode?: string | null }} state
 */
export function appliedValues(state) {
  return {
    ...(state.model ? { model: state.model } : {}),
    ...(state.effort ? { effort: state.effort } : {}),
    ...(state.permissionMode ? { permissionMode: state.permissionMode } : {}),
  }
}
