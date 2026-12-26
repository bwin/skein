// Effort levels shared by the server (`--effort`, `apply_flag_settings`) and the
// renderer (composer control, Settings, start settings).

/** @typedef {'low' | 'medium' | 'high' | 'xhigh' | 'max'} EffortLevel */
/** @typedef {'' | EffortLevel} EffortSetting Blank is the CLI default. */

/** Levels accepted by `--effort` and `apply_flag_settings`, lowest first. */
export const EFFORT_LEVELS = /** @type {const} */ ([
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
])

/**
 * Label of the blank option. The two screens word it differently today and
 * each keeps its own wording: the composer says `default`, Settings says
 * `CLI default`.
 */
export const EFFORT_BLANK_LABEL_SESSION = 'default'
export const EFFORT_BLANK_LABEL_SETTINGS = 'CLI default'

/**
 * Options for a picker: the blank (CLI default) entry, then every level.
 * @param {string} blankLabel
 * @returns {{ value: EffortSetting, label: string }[]}
 */
export function effortOptions(blankLabel) {
  return [
    { value: '', label: blankLabel },
    ...EFFORT_LEVELS.map((level) => ({ value: level, label: level })),
  ]
}

/**
 * @param {unknown} value
 * @returns {value is EffortLevel}
 */
export function isEffortLevel(value) {
  return EFFORT_LEVELS.includes(/** @type {EffortLevel} */ (value))
}
