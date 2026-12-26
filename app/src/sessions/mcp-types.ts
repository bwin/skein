// The project MCP consent: what the server reports and what the user answers.

export type McpServerTransport = 'stdio' | 'http' | 'sse' | 'ws' | 'unknown'

/** Sanitized server description; env/header values never reach the browser. */
export interface McpServerInfo {
  name: string
  type: McpServerTransport
  command?: string
  argsDisplay?: string
  url?: string
  envKeys?: string[]
  headerKeys?: string[]
  hasSecret: boolean
  risk: string
}

export interface McpConsentInspection {
  cwd: string
  projectKey: string
  filePath: string
  hash: string | null
  servers: McpServerInfo[]
  error: string | null
}

/** `attach`: the first send resumes an existing session's process. */
export type McpConsentMode = 'create' | 'attach'

export interface McpConsentRequest {
  mode: McpConsentMode
  cwd: string
  projectName: string
  info: McpConsentInspection
}

/** Sent with a create or a process-starting send. `null`: no project servers. */
export interface McpConsentSelection {
  hash: string | null
  servers: string[]
}

/** `'cancelled'` is distinct from `null` (no project servers). */
export type McpConsentOutcome = McpConsentSelection | null | 'cancelled'

export interface McpConsentDecision {
  cancel?: boolean
  servers?: string[]
}
