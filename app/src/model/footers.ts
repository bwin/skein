// The metadata line under each assistant turn.
import type { AssistantEvent, ReplayEvent, ResultEvent } from '../types'
import type { Entry, ReplayModel } from './types'
import { numberValue } from './values'

/**
 * One footer per assistant turn. `key` is the transcript entry it follows;
 * `turn` is a zero-based index used by the hover/focus reveal. Metrics are
 * null when the source did not carry them: the footer never guesses a
 * per-turn duration, cost or clock from a session-wide total.
 */
export interface TurnFooter {
  key: string
  turn: number
  firstOrder: number
  lastOrder: number
  provider: 'claude'
  model: string | null
  effort: string | null
  durationMs: number | null
  /**
   * Output tokens per second, only from a real result that carried both API
   * timing and output tokens. Replay has no result row, so it stays null.
   */
  tokensPerSecond: number | null
  costUsd: number | null
  finishedAt: number | null
}

export interface TimedReplayEvent {
  t: number
  event: ReplayEvent
}

/**
 * Short model label used by the turn footer: `claude-opus-5-5` becomes
 * `opus-5.5`, `claude-fable-5-2` becomes `fable-5.2`, and a trailing
 * eight-digit date is dropped. Unknown or synthetic ids return null.
 */
export function shortenModelName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let name = value.trim()
  if (!name || name === '<synthetic>') return null
  name = name
    .replace(/^claude-/, '')
    .replace(/-\d{8}$/, '')
    .replace(/-\d{4}-\d{2}-\d{2}$/, '')
  if (!name) return null

  const parts = name.split('-')
  for (let index = parts.length - 1; index >= 1; index -= 1) {
    if (/^\d+$/.test(parts[index]) && /^\d+$/.test(parts[index - 1])) {
      parts.splice(index - 1, 2, `${parts[index - 1]}.${parts[index]}`)
      break
    }
  }
  return parts.join('-')
}

function mainAssistantModel(
  events: readonly TimedReplayEvent[],
  firstOrder: number,
  lastOrder: number,
): string | null {
  let model: string | null = null
  const end = Math.min(lastOrder, events.length - 1)
  for (let index = Math.max(0, firstOrder); index <= end; index += 1) {
    const event = events[index]?.event
    if (!event || event.type !== 'assistant') continue
    const assistant = event as AssistantEvent
    if (assistant.parent_tool_use_id) continue
    const record = assistant as Record<string, unknown>
    if (record.isSidechain === true) continue
    if (record.isApiErrorMessage === true) continue
    if (
      typeof record.madeBy === 'string' &&
      record.madeBy &&
      record.madeBy !== 'model'
    ) {
      continue
    }
    const raw = assistant.message?.model
    if (typeof raw !== 'string') continue
    const clean = raw.trim()
    if (!clean || clean === '<synthetic>') continue
    model = clean
  }
  return model ? shortenModelName(model) : null
}

function isSyntheticResult(event: ResultEvent): boolean {
  const uuid = typeof event.uuid === 'string' ? event.uuid : ''
  return uuid.startsWith('imported-result-')
}

interface TurnRun {
  firstOrder: number
  lastOrder: number
  startOrder: number
  key: string
}

/**
 * Split one entry list into assistant runs. A user text entry closes the
 * current run and opens the next; every other entry extends the open run, and
 * the run's key is its last entry. Root and branch footers share this so turn
 * boundaries cannot drift between the two views.
 */
function collectRuns(entries: readonly Entry[]): {
  runs: TurnRun[]
  promptOrders: number[]
} {
  const promptOrders: number[] = []
  const runs: TurnRun[] = []
  let openRun: TurnRun | null = null
  let runStartOrder = 0

  for (const entry of entries) {
    if (entry.kind === 'seam') {
      // A boundary belongs to the transcript, not to the assistant run above
      // or below it. Skipping it keeps the footer keyed to the last real entry.
      continue
    }
    if (entry.kind === 'text' && entry.role === 'user') {
      promptOrders.push(entry.order)
      openRun = null
      runStartOrder = entry.order + 1
      continue
    }
    if (!openRun) {
      openRun = {
        firstOrder: entry.order,
        lastOrder: entry.order,
        startOrder: runStartOrder,
        key: entry.key,
      }
      runs.push(openRun)
      continue
    }
    openRun.lastOrder = Math.max(openRun.lastOrder, entry.order)
    openRun.key = entry.key
  }

  return { runs, promptOrders }
}

function trimmedOption(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/**
 * Per-turn metadata for the transcript footer. Turn boundaries are the root
 * assistant entries between user prompts; duration, cost and clock come only
 * from real result events (`result.duration_ms`, the delta of the cumulative
 * `result.total_cost_usd`, and `startedAt + t`). The loader's synthetic
 * `imported-result-*` is session-wide, so it is deliberately ignored for every
 * per-turn value.
 *
 * Output speed comes only from a real result that carried `duration_api_ms`
 * and `usage.output_tokens`. Replayed turns have no result row, so their rate
 * is null and renders as `—`; it is never estimated or averaged.
 *
 * `events` must be the same ordered array `buildModel` was run on: entry.order
 * is an index into it.
 */
export function buildTurnFooters(
  model: ReplayModel,
  events: readonly TimedReplayEvent[],
  options: { effort?: string | null; startedAt?: number | null } = {},
): TurnFooter[] {
  const { runs, promptOrders } = collectRuns(model.entries)

  interface ResultRecord {
    index: number
    durationMs: number | null
    totalCostUsd: number | null
    deltaCostUsd: number | null
    t: number | null
    tokensPerSecond: number | null
  }
  const resultRecords: ResultRecord[] = []
  let previousTotal: number | null | undefined
  for (let index = 0; index < events.length; index += 1) {
    const entry = events[index]
    const event = entry?.event
    if (!event || event.type !== 'result') continue
    const resultEvent = event as ResultEvent
    if (isSyntheticResult(resultEvent)) continue
    const record = resultEvent as Record<string, unknown>
    if (record.isSidechain === true) continue
    if (typeof record.parent_tool_use_id === 'string' && record.parent_tool_use_id) {
      continue
    }

    const total = numberValue(resultEvent.total_cost_usd)
    let delta: number | null = null
    if (previousTotal === undefined) {
      delta = total
    } else if (previousTotal !== null && total !== null) {
      const difference = total - previousTotal
      delta = difference >= 0 ? difference : null
    }
    previousTotal = total

    const outputTokens = numberValue(resultEvent.usage?.output_tokens)
    const apiMs = numberValue(resultEvent.duration_api_ms)
    resultRecords.push({
      index,
      durationMs: numberValue(resultEvent.duration_ms),
      totalCostUsd: total,
      deltaCostUsd: delta,
      t: numberValue(entry.t),
      tokensPerSecond:
        outputTokens !== null &&
        apiMs !== null &&
        outputTokens > 0 &&
        apiMs > 0
          ? outputTokens / (apiMs / 1_000)
          : null,
    })
  }

  const effort = trimmedOption(options.effort)
  const startedAt =
    typeof options.startedAt === 'number' && Number.isFinite(options.startedAt)
      ? options.startedAt
      : null

  return runs.map((run, turn) => {
    let nextPrompt = events.length
    for (const order of promptOrders) {
      if (order > run.lastOrder) {
        nextPrompt = order
        break
      }
    }

    let result: ResultRecord | null = null
    for (const record of resultRecords) {
      if (record.index > run.lastOrder && record.index < nextPrompt) {
        result = record
      }
    }

    // A real result closes the turn. Do not let an assistant event after it
    // (before the next prompt) supply the model for this turn.
    const modelEnd = result
      ? Math.min(result.index - 1, nextPrompt - 1)
      : nextPrompt - 1

    return {
      key: run.key,
      turn,
      firstOrder: run.firstOrder,
      lastOrder: run.lastOrder,
      provider: 'claude',
      model: mainAssistantModel(events, run.startOrder, modelEnd),
      effort,
      durationMs: result?.durationMs ?? null,
      tokensPerSecond: result?.tokensPerSecond ?? null,
      costUsd: result?.deltaCostUsd ?? null,
      finishedAt:
        result && startedAt !== null && result.t !== null
          ? startedAt + result.t
          : null,
    }
  })
}

/**
 * Footers for a subagent branch, using the same run boundaries as the root.
 *
 * A child JSONL has no `result` events: duration, cost, finish time and token
 * speed have no reliable per-turn source there. They stay `null` and render as
 * `—`; the app must not borrow the parent session's totals or infer a clock
 * from message timestamps. Only provider, model and effort are known, from the
 * caller's session state.
 *
 * `events` is accepted so the branch and root call sites stay symmetric, but it
 * is deliberately unread: no child event carries per-turn metrics.
 */
export function buildBranchTurnFooters(
  entries: readonly Entry[],
  _events: readonly TimedReplayEvent[],
  options: { model?: string | null; effort?: string | null } = {},
): TurnFooter[] {
  const { runs } = collectRuns(entries)
  const model = shortenModelName(options.model)
  const effort = trimmedOption(options.effort)

  return runs.map((run, turn) => ({
    key: run.key,
    turn,
    firstOrder: run.firstOrder,
    lastOrder: run.lastOrder,
    provider: 'claude',
    model,
    effort,
    durationMs: null,
    tokensPerSecond: null,
    costUsd: null,
    finishedAt: null,
  }))
}
