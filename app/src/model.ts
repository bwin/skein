// The transcript model: what the session views read from a list of stream
// events. The parts live in `./model/`; import them from here.

// Declared here, not in `./model/types`: `status.test.mjs` reads the union
// from this file's text.
export type TaskStatus = 'queued' | 'running' | 'completed' | 'failed' | 'async-launched'

export { EMPTY_CONTEXT, EMPTY_MODEL } from './model/types'
export type {
  Branch,
  CompactionMetadata,
  CompactionSeamEntry,
  ContextMeter,
  DenialInfo,
  Entry,
  ReplayModel,
  TaskInfo,
  TextEntry,
  ThinkingEntry,
  ToolEntry,
  ToolResultView,
} from './model/types'
export { buildModel } from './model/build'
export { readCompactionMetadata } from './model/compaction'
export {
  buildBranchTurnFooters,
  buildTurnFooters,
  shortenModelName,
} from './model/footers'
export type { TimedReplayEvent, TurnFooter } from './model/footers'
export {
  branchCallCount,
  countAgentSubtree,
  getTaskCost,
  getTaskElapsedMs,
  getTaskSummary,
  getTaskUsage,
  isActiveStatus,
  parseTaskHandback,
  taskAncestors,
  taskStatus,
} from './model/tasks'
export type { ParsedHandback } from './model/tasks'
export { stringField, toRecord } from './model/values'
