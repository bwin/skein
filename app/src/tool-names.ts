// Display-only names for MCP tools.
//
// The raw name (`mcp__<server>__<tool>`) is the identity everywhere: grouping,
// counts, permissions, `data-mm-tool` and tone classification all keep using
// it. This helper only exposes a readable form for the group summary, its
// tooltip and aria text. A UUID server is shortened for display; the full UUID
// stays in `raw`.

export interface ToolDisplayName {
  /** Display server prefix, or null when the raw name is not a valid MCP name. */
  server: string | null
  /** Tool segment, with any `__` inside it preserved. */
  tool: string
  /** `server:tool`, or the raw name when it is not a valid MCP name. */
  display: string
  /** The source-of-truth name this display was derived from. */
  raw: string
}

const MCP_PREFIX = 'mcp__'
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function unchanged(raw: string): ToolDisplayName {
  return { server: null, tool: raw, display: raw, raw }
}

/**
 * Format one tool name for display.
 *
 * `mcp__seedbank__list_seeds` becomes `seedbank:list_seeds`. The split is at
 * the first `__` inside the rest of the name, so `mcp__server__tool__part`
 * keeps `tool__part` as the tool. UUID servers shorten to their first eight
 * characters plus an ellipsis: `f0e1d2c3-…:batch`.
 *
 * Names without the `mcp__` prefix and malformed prefixes (`mcp__only`, an
 * empty server or an empty tool) are returned unchanged with `server: null`.
 */
export function formatToolName(raw: string): ToolDisplayName {
  if (!raw.startsWith(MCP_PREFIX)) return unchanged(raw)

  const rest = raw.slice(MCP_PREFIX.length)
  const split = rest.indexOf('__')
  if (split <= 0 || split + 2 >= rest.length) return unchanged(raw)

  const server = rest.slice(0, split)
  const tool = rest.slice(split + 2)
  const label = UUID_RE.test(server) ? `${server.slice(0, 8)}-…` : server
  return {
    server: label,
    tool,
    display: `${label}:${tool}`,
    raw,
  }
}
