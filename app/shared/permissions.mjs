// Permission modes a session can be created or resumed with. The wording is
// the product's: `default` is denied for promptable tools because Skein has no
// prompt channel.

/** @typedef {'acceptEdits' | 'default' | 'bypassPermissions'} PermissionMode */

export const PERMISSION_MODE_OPTIONS = /** @type {const} */ ([
  { value: 'acceptEdits', label: 'acceptEdits — edits approved' },
  { value: 'default', label: 'default — promptable tools denied' },
  { value: 'bypassPermissions', label: 'bypassPermissions — no checks' },
])

/** The accepted mode values, in menu order. */
export const PERMISSION_MODES = /** @type {PermissionMode[]} */ (
  PERMISSION_MODE_OPTIONS.map((mode) => mode.value)
)

/** @type {PermissionMode} */
export const DEFAULT_PERMISSION_MODE = 'acceptEdits'

/**
 * @param {unknown} value
 * @returns {value is PermissionMode}
 */
export function isPermissionMode(value) {
  return PERMISSION_MODES.includes(/** @type {PermissionMode} */ (value))
}

// Two lists on purpose. PERMISSION_MODES is what Skein OFFERS: the page and
// every request that chooses a mode may only name these. CLI_PERMISSION_MODES
// is what the CLI KNOWS: a session started elsewhere can sit in plan, auto or
// dontAsk, and Skein must still resume it and keep that mode. Never widen the
// first list to make the second work.

/** Every mode the CLI accepts (`--permission-mode`, `set_permission_mode`). */
export const CLI_PERMISSION_MODES = /** @type {const} */ ([
  'acceptEdits',
  'auto',
  'bypassPermissions',
  'default',
  'dontAsk',
  'plan',
])

/** The strictest mode: what an unknown recorded mode falls back to. */
export const STRICTEST_PERMISSION_MODE = 'default'

/**
 * @param {unknown} value
 * @returns {boolean} True for any mode the CLI knows, offered by Skein or not.
 */
export function isCliPermissionMode(value) {
  return CLI_PERMISSION_MODES.includes(/** @type {any} */ (value))
}

/**
 * The mode to start a process with for a mode recorded elsewhere. A mode the
 * CLI knows is kept as it is; anything else becomes the strictest, never a
 * looser one.
 * @param {unknown} recorded
 * @returns {string}
 */
export function startModeFromRecord(recorded) {
  return isCliPermissionMode(recorded)
    ? /** @type {string} */ (recorded)
    : STRICTEST_PERMISSION_MODE
}

/**
 * Bypass can be chosen only when a process starts (decision 69). On a running
 * process it is refused, also when that process started with it.
 * @param {unknown} mode
 * @returns {boolean}
 */
export function isBypassMode(mode) {
  return mode === 'bypassPermissions'
}
