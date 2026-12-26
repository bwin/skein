// Which entries stand together: turn stamps and footers, tool groups, half-turns.
// Pure functions over the entry list; `EntryList` renders the result.
import type { Entry, ThinkingEntry, ToolEntry, TurnFooter } from '../../model'

/** A step that can stand in a tool run. */
export type GroupStep = ToolEntry | ThinkingEntry

export interface StampedEntry {
  entry: Entry
  turn: number | undefined
  /** Footer emitted immediately after this entry, if one keys off it. */
  footer: TurnFooter | null
}

export interface RenderUnit {
  /** One entry, or a whole run of tool/thinking steps. */
  items: StampedEntry[]
}

/**
 * Resolve the turn stamp and trailing footer for every entry before grouping.
 * A group may only contain entries with the same stamp, so the walk has to
 * finish first; grouping afterwards keeps the footer cursor and the
 * hover/focus turn exactly as the ungrouped list produced them.
 */
export function stampEntries(
  entries: Entry[],
  turnFooters: TurnFooter[],
): StampedEntry[] {
  let activeTurn: number | null = null
  let footerCursor = 0
  const stamped: StampedEntry[] = []

  for (const entry of entries) {
    if (entry.kind === 'seam') {
      // The boundary is not a turn: it neither opens nor closes the assistant
      // half-turn. It is emitted as a plain row.
      stamped.push({ entry, turn: undefined, footer: null })
      continue
    }

    if (entry.kind === 'text' && entry.role === 'user') {
      activeTurn = null
    } else if (activeTurn === null && turnFooters.length > 0) {
      while (
        footerCursor < turnFooters.length &&
        turnFooters[footerCursor].lastOrder < entry.order
      ) {
        footerCursor += 1
      }
      const candidate = turnFooters[footerCursor]
      if (
        candidate &&
        entry.order >= candidate.firstOrder &&
        entry.order <= candidate.lastOrder
      ) {
        activeTurn = candidate.turn
      }
    }
    const turn = activeTurn ?? undefined

    const footer = turnFooters[footerCursor]
    const showFooter = footer !== undefined && footer.key === entry.key
    if (showFooter) {
      footerCursor += 1
      activeTurn = null
    }

    stamped.push({
      entry,
      turn,
      footer: showFooter ? footer : null,
    })
  }

  return stamped
}

function isGroupStep(entry: Entry): entry is GroupStep {
  return entry.kind === 'tool' || entry.kind === 'thinking'
}

/** The steps of a run; a lone step is a run of one. */
export function runSteps(unit: RenderUnit): GroupStep[] {
  return unit.items.map((item) => item.entry).filter(isGroupStep)
}

/**
 * Whether a run shows as a tool group: at least two steps and at least one real
 * tool call. One call, or thoughts alone, show as plain rows. A tool/thought
 * pair groups: the thought is a step next to the call, not a second kind of
 * tool row.
 */
export function isToolGroup(steps: GroupStep[]): boolean {
  return steps.length >= 2 && steps.some((step) => step.kind === 'tool')
}

/**
 * Chunk a stamped list at render time. A consecutive run of tool calls and
 * thoughts is one unit from its first step on, so a row keeps its place in the
 * tree when the next step turns the run into a group. A task, text entry, turn
 * footer, seam or a different turn stamp breaks the run.
 */
export function buildRenderUnits(stamped: StampedEntry[]): RenderUnit[] {
  const units: RenderUnit[] = []
  let index = 0

  while (index < stamped.length) {
    const first = stamped[index]
    let end = index + 1
    while (
      end < stamped.length &&
      isGroupStep(first.entry) &&
      isGroupStep(stamped[end].entry) &&
      !stamped[end - 1].footer &&
      stamped[end].turn === first.turn
    ) {
      end += 1
    }
    units.push({ items: stamped.slice(index, end) })
    index = end
  }

  return units
}

interface AssistantRenderGroup {
  kind: 'assistant'
  /** First unit's first entry key; a new half-turn gets a new group. */
  key: string
  units: RenderUnit[]
}

interface UnitRenderGroup {
  kind: 'unit'
  unit: RenderUnit
}

type RenderGroup = AssistantRenderGroup | UnitRenderGroup

/**
 * Group the render units into user rows, standalone seams and one assistant
 * half-turn. A user text unit closes the assistant group. A compaction seam
 * inside assistant content stays in that half-turn, so it never splits the
 * turn or grows a second header; a seam with no open group is standalone.
 */
export function buildRenderGroups(units: RenderUnit[]): RenderGroup[] {
  const groups: RenderGroup[] = []
  let assistant: AssistantRenderGroup | null = null

  for (const unit of units) {
    const entry = unit.items[0].entry
    if (entry.kind === 'seam') {
      if (assistant) {
        assistant.units.push(unit)
      } else {
        groups.push({ kind: 'unit', unit })
      }
      continue
    }
    if (entry.kind === 'text' && entry.role === 'user') {
      assistant = null
      groups.push({ kind: 'unit', unit })
      continue
    }
    if (!assistant) {
      assistant = { kind: 'assistant', key: entry.key, units: [] }
      groups.push(assistant)
    }
    assistant.units.push(unit)
  }

  return groups
}

