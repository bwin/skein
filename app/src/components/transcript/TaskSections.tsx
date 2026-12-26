import { useMemo } from 'react'
import type { Entry, ReplayModel, TaskInfo } from '../../model'
import { buildBranchTurnFooters } from '../../model'
import { countLines } from '../../format'
import type { AnchoredDisclosure } from '../../ui/useAnchoredDisclosure'
import { Tooltip } from '../Tooltip'
import { DisclosureHead } from '../ui/DisclosureHead'
import { BlockChevron } from './BlockChevron'
import { EntryList } from './EntryList'
import { TaskPrompt } from './TaskPrompt'

// The two disclosures of a task card. Their heads are siblings in the card, so
// they share one sticky stack: each section renders a fragment, not a wrapper.

export function PromptSection({
  text,
  toolUseId,
  disclosure,
}: {
  text: string
  toolUseId: string
  disclosure: AnchoredDisclosure<HTMLElement>
}) {
  const { open, mounted, toggle, bodyId, bodyProps } = disclosure
  const lines = countLines(text)
  return (
    <>
      <Tooltip content={open ? 'Hide task prompt' : 'Show task prompt'}>
        <DisclosureHead
          open={open}
          bodyId={bodyId}
          onToggle={toggle}
          blockHead="task-toggle"
          stickyOpen={open}
          chevron={false}
          className="task-toggle task-prompt-toggle"
        >
          <span>{open ? 'hide' : 'show'} task prompt</span>
          <span className="task-toggle-count">
            {lines} line{lines === 1 ? '' : 's'}
          </span>
          <BlockChevron open={open} />
        </DisclosureHead>
      </Tooltip>
      {mounted ? (
        // The node stays when the prompt closes. Only its class goes, because
        // the test task-prompt-sticky pins that a closed prompt has no
        // `.task-prompt-body`.
        <div className={open ? 'task-prompt-body' : undefined} {...bodyProps}>
          <TaskPrompt text={text} toolUseId={toolUseId} />
        </div>
      ) : null}
    </>
  )
}

export function BranchSection({
  entries,
  task,
  model,
  onFocus,
  initialExpandedTaskUseId,
  baseDepth,
  disclosure,
}: {
  entries: Entry[]
  task: TaskInfo | undefined
  model: ReplayModel
  onFocus: (taskId: string) => void
  initialExpandedTaskUseId?: string
  baseDepth?: number
  disclosure: AnchoredDisclosure<HTMLElement>
}) {
  const { open, mounted, toggle, bodyId, bodyProps } = disclosure
  const taskModel = task?.model
  const effort = task?.effort
  // A child has no result events, so only model and effort are known; the other
  // values print as dashes, as in the subagent pane.
  const footers = useMemo(
    () => buildBranchTurnFooters(entries, [], { model: taskModel, effort }),
    [entries, taskModel, effort],
  )
  return (
    <>
      <DisclosureHead
        open={open}
        bodyId={bodyId}
        onToggle={toggle}
        blockHead="task-toggle"
        stickyOpen={open}
        chevron={false}
        className="task-toggle"
      >
        <span>{open ? 'hide' : 'show'} branch transcript</span>
        <span className="task-toggle-count">
          {entries.length} block{entries.length === 1 ? '' : 's'}
        </span>
        <BlockChevron open={open} />
      </DisclosureHead>
      {mounted ? (
        <div className="task-body" data-mm-part="task-body" {...bodyProps}>
          <EntryList
            entries={entries}
            model={model}
            onFocus={onFocus}
            nested
            initialExpandedTaskUseId={initialExpandedTaskUseId}
            footers={footers}
            baseDepth={baseDepth}
          />
        </div>
      ) : null}
    </>
  )
}
