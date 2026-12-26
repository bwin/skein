// Model, permission mode and effort of a running process: following what the
// CLI reports, and changing them with control requests (W2.21).
//
// Measured on CLI 2.1.327: `set_model` answers `{ model }` (the full id, also
// for an alias), `set_permission_mode` answers `{ mode }` and emits a
// `system/status` event with `permissionMode` only when the mode really
// changed, `get_settings.applied` has model and effort but NO permission
// mode. `set_model` without a model resets to the CLI default, so a model is
// never sent unless it is a non-empty string.
import { normalizeApplied } from './live-control.mjs'
import { LiveError } from './live-error.mjs'

/** CLI refusals that mean "the value is wrong", not "the CLI failed". */
const MODEL_UNKNOWN = new Set(['not_found', 'catalog_unknown'])

/**
 * @typedef {{ model?: string, permissionMode?: string, effort?: string | null }} SettingsChange
 * @typedef {{ status: string, model: string | null, effort: string | null, permissionMode: string | null }} AppliedState
 */

/**
 * Follow the values the CLI reports in its own events: `system/init` carries
 * model and mode, a mode change arrives as `system/status` with
 * `permissionMode`. Subagent events are not the session's.
 * @param {AppliedState} state
 * @param {any} event
 * @returns {boolean} True when `state` changed.
 */
export function noteApplied(state, event) {
  if (event?.type !== 'system' || event.parent_tool_use_id) return false
  const fromInit = event.subtype === 'init'
  if (!fromInit && event.subtype !== 'status') return false
  let changed = false
  const mode = event.permissionMode
  if (typeof mode === 'string' && mode && mode !== state.permissionMode) {
    state.permissionMode = mode
    changed = true
  }
  const model = fromInit ? event.model : null
  if (typeof model === 'string' && model && model !== state.model) {
    state.model = model
    changed = true
  }
  return changed
}

/** A mode-change status event says nothing about whether a turn is running. */
export function isModeOnlyStatus(event) {
  return event?.subtype === 'status' && event.status == null && Boolean(event.permissionMode)
}

/** @param {any} live @param {Partial<AppliedState>} patch */
function commit(live, patch) {
  let changed = false
  for (const [key, value] of Object.entries(patch)) {
    // An effort of null is a value ("the CLI default"); for the rest, blank is unknown.
    if ((value || (key === 'effort' && value === null)) && live.state[key] !== value) {
      live.state[key] = value
      changed = true
    }
  }
  if (changed) live.emit('state', live.snapshot())
}

/**
 * What the process reports now: the CLI's `applied` block plus the permission
 * mode, which the CLI does not put there (it comes from its own answers and
 * events). The model it reports becomes the session's model.
 * @param {any} live a LiveSession
 */
export async function readSettings(live) {
  const child = live.child
  const payload = await live.requestControl({ subtype: 'get_settings' })
  const applied = normalizeApplied(payload?.applied)
  if (!applied) {
    throw new LiveError('get_settings returned no applied settings.', 502)
  }
  if (live.child === child) commit(live, { model: applied.model, effort: applied.effort })
  return { ...applied, permissionMode: live.state.permissionMode }
}

/**
 * Read the applied model once the process runs, so the state carries it before
 * the first turn. Never fatal: the state keeps what was requested.
 * @param {any} live
 */
export async function syncApplied(live) {
  try {
    await live.getSettings()
  } catch {
    // Nothing to do; the next read or event fills it in.
  }
}

/** @param {unknown} error @param {string} field */
function refusal(error, field) {
  if (!(error instanceof LiveError)) return error
  const cli = /** @type {any} */ (error).cliCode
  if (field === 'model' && MODEL_UNKNOWN.has(cli)) {
    return new LiveError(error.message, 400, { code: 'model_unknown' })
  }
  if (field === 'permissionMode' && cli === 'invalid_mode') {
    return new LiveError(error.message, 400, { code: 'invalid_permission_mode' })
  }
  if (field === 'permissionMode' && cli === 'bypass_not_launched') {
    return new LiveError(error.message, 409, { code: 'bypass_only_at_start' })
  }
  const code = /** @type {any} */ (error).code ?? cli ?? 'settings_refused'
  return new LiveError(error.message, error.statusCode, { code })
}

/**
 * Apply the changes in a fixed order (model, permissionMode, effort), then
 * read the process back. A field that is left out is not touched. Everything
 * is validated before this runs, so a later step fails only when the CLI
 * refuses it; then the steps before it stay applied (undoing them is a second
 * request that can fail too), and the error says which ones and carries what
 * the process reports now.
 * @param {any} live a LiveSession
 * @param {SettingsChange} changes
 */
export async function applySettings(live, changes) {
  /** @type {string[]} */
  const changed = []
  /** @type {Partial<AppliedState>} */
  const patch = {}
  let field = ''
  try {
    if (changes.model !== undefined) {
      field = 'model'
      const answer = await live.requestControl({ subtype: 'set_model', model: changes.model })
      patch.model = typeof answer?.model === 'string' ? answer.model : changes.model
      changed.push(field)
    }
    if (changes.permissionMode !== undefined) {
      field = 'permissionMode'
      const mode = changes.permissionMode
      const answer = await live.requestControl({ subtype: 'set_permission_mode', mode })
      patch.permissionMode = typeof answer?.mode === 'string' ? answer.mode : mode
      changed.push(field)
    }
    if (changes.effort !== undefined) {
      field = 'effort'
      await live.requestControl({
        subtype: 'apply_flag_settings',
        settings: { effortLevel: changes.effort },
      })
      patch.effort = changes.effort
      changed.push(field)
    }
  } catch (error) {
    commit(live, patch)
    const failure = refusal(error, field)
    if (failure instanceof LiveError) {
      const applied = await live.getSettings().catch(() => null)
      Object.assign(failure, { extra: { field, changed, applied } })
    }
    throw failure
  }
  commit(live, patch)
  return { applied: await live.getSettings(), changed }
}
