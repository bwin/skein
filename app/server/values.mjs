// Small value guards shared by the server modules.

/**
 * @param {unknown} value
 * @returns {number | null} The value when it is a finite number, else `null`.
 */
export function numberValue(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
