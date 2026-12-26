// Reading the CLI's answers to control requests.
import { LiveError } from './live-error.mjs'

/** @param {any} response */
function controlErrorText(response) {
  const candidates = [response?.error, response?.response?.error]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim()
    if (candidate && typeof candidate === 'object') {
      const message = candidate.message ?? candidate.error
      if (typeof message === 'string' && message.trim()) return message.trim()
    }
  }
  if (typeof response?.message === 'string' && response.message.trim()) {
    return response.message.trim()
  }
  return response?.subtype === 'error' ? 'Control request failed.' : ''
}

/**
 * The refusal a control_response carries, or null for a success. The CLI's
 * `error_code` (for example `bypass_not_launched`, `not_found`) is kept as
 * `cliCode` so a caller can name the refusal for the page.
 * @param {any} response
 * @returns {LiveError | null}
 */
export function controlFailure(response) {
  const text = controlErrorText(response)
  if (!text) return null
  const failure = new LiveError(text, 502)
  const code = response?.error_code ?? response?.response?.error_code
  if (typeof code === 'string' && code) /** @type {any} */ (failure).cliCode = code
  return failure
}

/**
 * The `applied` block of get_settings, with model and effort as string or null.
 * @param {any} value
 */
export function normalizeApplied(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  return {
    ...value,
    model:
      typeof value.model === 'string' && value.model ? value.model : null,
    effort:
      typeof value.effort === 'string' && value.effort ? value.effort : null,
  }
}
