// The one error a refused request throws. The HTTP layer turns it into JSON.

export class LiveError extends Error {
  /**
   * @param {string} message A sentence the page can show.
   * @param {number} [statusCode]
   * @param {{ code?: string, extra?: Record<string, unknown> }} [detail] `code`
   *   names the refusal for the page; `extra` is added to the JSON body.
   */
  constructor(message, statusCode = 400, detail = {}) {
    super(message)
    this.name = 'LiveError'
    this.statusCode = statusCode
    if (detail.code) /** @type {any} */ (this).code = detail.code
    if (detail.extra) /** @type {any} */ (this).extra = detail.extra
  }
}
