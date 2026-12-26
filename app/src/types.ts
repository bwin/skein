export interface EventBase {
  type: string
  subtype?: string
  uuid?: string
  [key: string]: unknown
}

export interface TextContentBlock {
  type: 'text'
  text?: string
  [key: string]: unknown
}

export interface ToolUseContentBlock {
  type: 'tool_use'
  id?: string
  name?: string
  input?: unknown
  [key: string]: unknown
}

export interface ToolResultContentItem {
  type: string
  text?: string
  [key: string]: unknown
}

export interface ToolResultBlock {
  type: 'tool_result'
  tool_use_id?: string
  content?: string | ToolResultContentItem[] | null
  is_error?: boolean
  [key: string]: unknown
}

export interface ThinkingContentBlock {
  type: 'thinking'
  thinking?: string
  [key: string]: unknown
}

export interface AttachmentSource {
  type?: string
  media_type?: string
  data?: string
  url?: string
  [key: string]: unknown
}

export interface ImageContentBlock {
  type: 'image'
  source?: AttachmentSource
  [key: string]: unknown
}

export interface DocumentContentBlock {
  type: 'document'
  source?: AttachmentSource
  [key: string]: unknown
}

export interface OtherContentBlock {
  type: string
  [key: string]: unknown
}

export type ContentBlock =
  | TextContentBlock
  | ToolUseContentBlock
  | ToolResultBlock
  | ThinkingContentBlock
  | ImageContentBlock
  | DocumentContentBlock
  | OtherContentBlock

export interface ApiMessage {
  id?: string
  role?: string
  content?: string | ContentBlock[]
  [key: string]: unknown
}

export interface ToolResultMeta {
  id?: string
  non_execution_kind?: string
  permission_decision?: {
    decision?: string
    source?: string
    [key: string]: unknown
  }
  [key: string]: unknown
}

export interface AssistantEvent extends EventBase {
  type: 'assistant'
  message?: ApiMessage
  parent_tool_use_id?: string | null
  agent_id?: string
  subagent_type?: string
  task_description?: string
}

export interface SkeinAttachmentMeta {
  id?: string
  kind?: string
  mime?: string
  name?: string
  size?: number
  width?: number | null
  height?: number | null
  previewUrl?: string
  inlineBase64?: string
  path?: string
  [key: string]: unknown
}

export interface UserEvent extends EventBase {
  type: 'user'
  message?: ApiMessage
  parent_tool_use_id?: string | null
  tool_use_result?: unknown
  tool_result_meta?: ToolResultMeta[] | null
  agent_id?: string
  subagent_type?: string
  task_description?: string
  /** Attachments normalized off the wire by the loader or the live echo. */
  skein_attachments?: SkeinAttachmentMeta[]
  /** App-side optimistic send that is waiting for the server's local echo. */
  skein_pending?: boolean
  skein_local?: boolean
  skein_queued?: boolean
  skein_attachment_count?: number
  skein_queue_state?: 'queued' | 'sending' | 'failed'
}

export interface TokenUsage {
  input_tokens?: number
  cache_read_input_tokens?: number
  cache_creation_input_tokens?: number
  output_tokens?: number
  iterations?: Array<TokenUsage & { type?: string }>
  [key: string]: unknown
}

export interface ModelUsageInfo {
  contextWindow?: number
  maxOutputTokens?: number
  [key: string]: unknown
}

export interface TaskUsage {
  total_tokens?: number
  tool_uses?: number
  duration_ms?: number
  [key: string]: unknown
}

export interface TaskPatch {
  status?: string
  end_time?: number
  [key: string]: unknown
}

export interface SystemEvent extends EventBase {
  type: 'system'
  subtype: string
  task_id?: string
  run_id?: string
  tool_use_id?: string
  description?: string
  subagent_type?: string
  is_backgrounded?: boolean
  spawn_depth?: number
  task_type?: string
  prompt?: string
  parent_task_id?: string
  patch?: TaskPatch
  status?: string
  summary?: string
  summary_is_report?: boolean
  output_file?: string
  usage?: TaskUsage
  last_tool_name?: string
  tool_name?: string
  agent_id?: string
  decision_reason_type?: string
  decision_reason?: string
  message?: string
  /** `system/compact_boundary` carries the realised compaction numbers. */
  compactMetadata?: unknown
}

export interface ToolProgressEvent extends EventBase {
  type: 'tool_progress'
  tool_use_id?: string
  parent_tool_use_id?: string | null
  tool_name?: string
  elapsed_time_seconds?: number
  heartbeat?: boolean
}

export interface PermissionDenial {
  tool_name?: string
  tool_use_id?: string
  tool_input?: unknown
}

export interface ResultEvent extends EventBase {
  type: 'result'
  total_cost_usd?: number
  num_turns?: number
  duration_ms?: number
  /** API time of the turn's requests; excludes tool execution. Live only. */
  duration_api_ms?: number
  is_error?: boolean
  permission_denials?: PermissionDenial[]
  usage?: TokenUsage
  modelUsage?: Record<string, ModelUsageInfo>
  local_command?: string
}

export type ReplayEvent =
  | AssistantEvent
  | UserEvent
  | SystemEvent
  | ToolProgressEvent
  | ResultEvent
  | EventBase
