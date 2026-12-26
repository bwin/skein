// What happens to a field by its name alone: kept because it is the CLI's own vocabulary
// or a count of what is in the file, or made up. A field that no rule names is an error,
// so a new CLI version cannot slip a real value through.
import { rateLimit, roundMs } from './numbers.mjs';
import { KNOWN_NAMES } from './setup.mjs';

const words = (text) => new Set(text.trim().split(/\s+/));
/** The vocabulary of the CLI: message types, states, names of its tools and models. */
const KEEP_TEXT = words(`type subtype role model status stop_reason stop_sequence service_tier speed inference_geo name tool_name
  last_tool_name subagent_type agentType task_type resolvedModel permissionMode apiKeySource claude_code_version output_style view_mode
  fast_mode_state fast_mode_disabled_reason terminal_reason kind producer thinking_display non_execution_kind decision source reason_type
  decision_reason_type error powershell_path capabilities toolsUsed behavior method query`);
/** Fields that name a tool or an agent: only names from setup.mjs may stay. */
const NAMES = words('name tool_name last_tool_name subagent_type agentType toolsUsed');
/** Positions and counts of what is in the file itself. */
const KEEP_COUNT = words(`index narration_block_indexes num_turns result_index queued_turn_count safety_stops spawn_depth tool_uses
  totalToolUseCount harnessNoteCount harnessTailCount startLine numFiles totalMatches attempt max_retries error_status
  elapsed_time_seconds requestId progressToken readCount searchCount bashCount editFileCount linesAdded linesRemoved otherToolCount
  spawned completed failed max_depth spawned_by_subagents started_in_background background foreground unset parent system user
  depth_limit concurrency_limit budget general-purpose`);
const DURATIONS = words(`duration_ms duration_api_ms ttft_ms ttft_stream_ms first_content_frame_ms time_to_request_ms totalDurationMs
  durationMs thinking_duration_ms retry_delay_ms`);

/** Yes or no: says nothing about a machine or an account. */
const FLAGS = words(`analytics_disabled product_feedback_disabled per_turn_effort_active ultrathink_available ultrathink_typed_raises
  is_error is_backgrounded canContinueAgent userModified truncated countIsComplete interrupted isImage noOutputExpected owned_by_subagent
  heartbeat isAsync canReadOutputFile summary_is_report`);
/** May only be null or empty; a value in one of them needs a rule of its own. */
const EMPTY = words(`additional_directories message content container stop_details usage input_transformations content_block delta input
  text thinking applied_edits filePath numLines totalLines api_error_status total_tokens structuredPatch originalFile description`);
/** Objects; the fields inside are looked at one by one. */
const OBJECTS = words(`caller context_management tool_result_meta permission_decision subagent_stats requested killed refused patch toolStats
  by_type diagnostics cache_miss_reason origin`);

export function createWalk(ids, shift) {
  const iso = (value) => new Date(Date.parse(value) + shift).toISOString();
  /** Every value whose name alone decides what happens to it. */
  const RULES = {
    uuid: ids.uuid, session_id: ids.uuid, request_id: (v) => ids.id('request', v), api_message_id: (v) => ids.id('message', v),
    tool_use_id: ids.tool, parent_tool_use_id: ids.tool, 'claudecode/toolUseId': ids.tool, id: ids.tool,
    task_id: ids.task, parent_task_id: ids.task, agent_id: ids.task, run_id: (v) => ids.id('run', v), runId: (v) => ids.id('run', v),
    messaging_socket_path: (v) => ids.id('pipe', v), signature: ids.opaque,
    timestamp: iso, end_time: (v) => v + shift, t: (v) => v + shift, receivedAt: (v) => v + shift, sentAt: (v) => v + shift, waitedMs: (v) => v,
    rate_limit_info: rateLimit,
  };
  const LISTED = [KEEP_TEXT, KEEP_COUNT, DURATIONS, FLAGS, EMPTY, OBJECTS];
  /** An object: every field by its own name. */
  const fields = (object) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, walk(value, key)]));
  function walk(value, key) {
    if (!(key in RULES) && !LISTED.some((list) => list.has(key))) throw new Error(`the unknown key "${key}"; give it a rule in scripts/scrub/fields.mjs`);
    if (value === null || value === '') return value;
    if (typeof value === 'boolean' && FLAGS.has(key)) return value;
    if (key in RULES) return RULES[key](value);
    if (Array.isArray(value)) return value.map((item) => walk(item, key));
    if (typeof value === 'object' && (OBJECTS.has(key) || Object.keys(value).length === 0)) return fields(value);
    if (typeof value === 'number' && DURATIONS.has(key)) return roundMs(value);
    if (NAMES.has(key) && !KNOWN_NAMES.has(value)) throw new Error(`"${key}" names a tool or an agent that scripts/scrub/setup.mjs does not know`);
    if ((typeof value === 'number' ? KEEP_COUNT : KEEP_TEXT).has(key)) return value;
    throw new Error(`an unexpected value in the key "${key}"; give it a rule in scripts/scrub/fields.mjs`);
  }
  return { walk, fields, iso };
}
