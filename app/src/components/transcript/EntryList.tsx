import { Fragment, type ReactNode } from 'react'
import type { Entry, ReplayModel, TurnFooter } from '../../model'
import { CompactionSeam } from '../CompactionSeam'
import { AssistantHalfTurn } from './AssistantHalfTurn'
import {
  buildRenderGroups,
  buildRenderUnits,
  runSteps,
  stampEntries,
  type RenderUnit,
} from './entry-groups'
import { RollupRow } from './RollupRow'
import { isDirectChild } from './task-display'
import { TaskCard } from './TaskCard'
import { TextEntryView } from './TextEntryView'
import { ToolGroup } from './ToolGroup'
import { TurnFooterView } from './TurnFooterView'

const NO_FOOTERS: TurnFooter[] = []

interface EntryListProps {
  entries: Entry[]
  model: ReplayModel
  onFocus: (taskId: string) => void
  nested?: boolean
  initialExpandedTaskUseId?: string
  footers?: TurnFooter[]
  /** Depth of the agent whose transcript this is; see `Transcript`. */
  baseDepth?: number
  /** Rendered before the entries; never stamped with a turn or footer. */
  leading?: ReactNode
  /** Rendered after the entries; never stamped with a turn or footer. */
  trailing?: ReactNode
}

export function EntryList({
  entries,
  model,
  onFocus,
  nested = false,
  initialExpandedTaskUseId,
  footers = NO_FOOTERS,
  baseDepth = 0,
  leading,
  trailing,
}: EntryListProps) {
  // Footers and turn stamps are resolved against the ungrouped list, then the
  // same stamped rows are chunked. The footer stays after the unit that
  // contains its last entry, never inside the unit.
  const groups = buildRenderGroups(
    buildRenderUnits(stampEntries(entries, footers)),
  )

  const rowFor = (unit: RenderUnit) => {
    const { entry, turn } = unit.items[0]
    if (entry.kind === 'tool' || entry.kind === 'thinking') {
      return <ToolGroup entries={runSteps(unit)} model={model} turn={turn} />
    }
    if (entry.kind === 'seam') {
      return <CompactionSeam phase="done" metadata={entry.metadata} />
    }
    if (entry.kind === 'text') {
      return <TextEntryView entry={entry} turn={turn} showRoleLine={false} />
    }
    const task = model.tasksByToolUseId[entry.toolUseId]
    if (task && !isDirectChild(task.spawnDepth, baseDepth)) {
      return (
        <RollupRow
          entry={entry}
          task={task}
          model={model}
          onFocus={onFocus}
          turn={turn}
        />
      )
    }
    return (
      <TaskCard
        entry={entry}
        task={task}
        model={model}
        onFocus={onFocus}
        initialExpandedTaskUseId={initialExpandedTaskUseId}
        turn={turn}
        baseDepth={baseDepth}
      />
    )
  }

  const renderUnit = (unit: RenderUnit) => {
    const { footer } = unit.items[unit.items.length - 1]
    return (
      <Fragment key={unit.items[0].entry.key}>
        {rowFor(unit)}
        {footer ? <TurnFooterView footer={footer} /> : null}
      </Fragment>
    )
  }

  return (
    <div
      className={nested ? 'entry-list is-nested' : 'entry-list'}
      data-mm-part="list"
    >
      {leading}
      {groups.map((group) =>
        group.kind === 'unit' ? (
          renderUnit(group.unit)
        ) : (
          <AssistantHalfTurn key={group.key} turn={group.units[0].items[0].turn}>
            {group.units.map(renderUnit)}
          </AssistantHalfTurn>
        ),
      )}
      {trailing}
    </div>
  )
}
