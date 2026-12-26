import { Fragment, memo, useCallback, useState } from 'react'
import type { ReplayModel, ToolEntry } from '../../model'
import { useAnchoredDisclosure } from '../../ui/useAnchoredDisclosure'
import { ThinkingBlock } from '../ThinkingBlock'
import { Tooltip } from '../Tooltip'
import { DisclosureHead } from '../ui/DisclosureHead'
import { BlockChevron } from './BlockChevron'
import { isToolGroup, type GroupStep } from './entry-groups'
import { HoldOpenRow } from './HoldOpenRow'
import { sameToolGroup } from './same-data'
import { ToolRow } from './ToolRow'
import {
  toolGroupLabel,
  toolGroupStatus,
  toolGroupSummary,
  toolGroupSummaryText,
  type ToolGroupSummaryItem,
} from './tool-summary'

function ToolTypes({ items, text }: { items: ToolGroupSummaryItem[]; text: string }) {
  return (
    <Tooltip content={text || 'tools'} attachTo="focusable-parent">
      <span className="tool-group-types">
        {items.length > 0
          ? items.map((item, index) => (
              <Fragment key={item.raw}>
                {index > 0 ? (
                  <span className="tool-group-sep" aria-hidden="true">
                    {' · '}
                  </span>
                ) : null}
                {item.server !== null ? (
                  <>
                    <span className="tool-group-server">{item.server}</span>
                    <span className="tool-group-colon" aria-hidden="true">
                      :
                    </span>
                  </>
                ) : null}
                <span className="tool-group-tool">{item.tool}</span>{' '}
                <span className="tool-group-count">×{item.count}</span>
              </Fragment>
            ))
          : '—'}
      </span>
    </Tooltip>
  )
}

function PinnedHead() {
  return (
    <div className="tool-group-pinned-head" data-mm-part="group-pinned-head">
      <b>pinned</b>
      <span aria-hidden="true">·</span>
      <span>failures stay visible while collapsed</span>
    </div>
  )
}

/** What the head says: how many calls, of which tools, and what went wrong. */
function GroupHead({
  tools,
  thoughts,
  denied,
  open,
  bodyId,
  onToggle,
}: {
  tools: ToolEntry[]
  thoughts: number
  denied: number
  open: boolean
  bodyId: string
  onToggle: () => void
}) {
  const failed = tools.filter((entry) => entry.result?.isError).length
  const summary = toolGroupSummary(tools)
  const summaryText = toolGroupSummaryText(summary)
  return (
    <DisclosureHead
      open={open}
      bodyId={bodyId}
      onToggle={onToggle}
      blockHead="tool-group"
      chevron={false}
      className="tool-group-head"
      aria-label={toolGroupLabel(
        tools.length,
        thoughts,
        failed,
        denied,
        summaryText,
      )}
    >
      <span className="tool-group-total">
        {tools.length}
        <small>{tools.length === 1 ? 'call' : 'calls'}</small>
      </span>
      <span className="tool-group-title">tool calls</span>
      <ToolTypes items={summary} text={summaryText} />
      {thoughts > 0 ? (
        <span className="tool-group-pill is-thought">
          {thoughts} thought{thoughts === 1 ? '' : 's'}
        </span>
      ) : null}
      {failed > 0 ? (
        <span className="tool-group-pill is-fail">{failed} failed</span>
      ) : null}
      {denied > 0 ? (
        <span className="tool-group-pill is-deny">{denied} denied</span>
      ) : null}
      <BlockChevron
        open={open}
        hint={open ? 'Collapse tool calls' : 'Expand tool calls'}
      />
    </DisclosureHead>
  )
}

const NONE: ReadonlySet<string> = new Set()

/**
 * The open state of a run. It is folded when it first shows as a group, unless
 * the reader had opened one of its rows before. After that only the reader
 * changes it.
 */
function useRunDisclosure(entries: GroupStep[], grouped: boolean) {
  const [open, setOpen] = useState(false)
  const [openRows, setOpenRows] = useState(NONE)
  const [wasGrouped, setWasGrouped] = useState(grouped)
  if (grouped !== wasGrouped) {
    setWasGrouped(grouped)
    if (grouped) setOpen(entries.some((entry) => openRows.has(entry.key)))
  }
  const onRowOpenChange = useCallback((key: string, rowOpen: boolean) => {
    setOpenRows((rows) => {
      const next = new Set(rows)
      if (rowOpen) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])
  const disclosure = useAnchoredDisclosure<HTMLElement>({
    open,
    onOpenChange: setOpen,
  })
  return { ...disclosure, onRowOpenChange }
}

/**
 * A run of consecutive tool calls and thoughts. A lone call, or thoughts without
 * a call, show as plain rows; from the second step on a run with a call is a
 * group: one container with a head. The frame is always there, so the rows are
 * the same instances when the run becomes a group.
 *
 * Groups start collapsed (see `useRunDisclosure`); failed/denied calls stay
 * visible in the mounted body while the rest of the rows are hidden. The group
 * head is the 07 sticky-stack header; the rows keep their original order, and
 * their own heads stack below the group head while the group is open.
 *
 * The body is mounted from the start and takes no `hidden`: the pinned rows are
 * rows of the same body, so the stylesheet hides the others.
 */
export const ToolGroup = memo(function ToolGroup({
  entries,
  model,
  turn,
}: {
  entries: GroupStep[]
  model: ReplayModel
  turn?: number
}) {
  const grouped = isToolGroup(entries)
  const { open, toggle, anchorRef, bodyId, onRowOpenChange } =
    useRunDisclosure(entries, grouped)
  const isDenied = (entry: ToolEntry) =>
    model.denials[entry.toolUseId] !== undefined
  const tools = entries.filter(
    (entry): entry is ToolEntry => entry.kind === 'tool',
  )
  const isPinned = (entry: ToolEntry) =>
    grouped && (entry.result?.isError === true || isDenied(entry))
  const pinnedOnly = !open && tools.some(isPinned)
  const look = grouped ? ' tool-group' : tools.length === 0 ? ' is-thoughts' : ''

  return (
    <HoldOpenRow frameRef={anchorRef} grouped={grouped}>
      <section
        className={`tool-run${look}`}
        data-mm-kind="tool-group"
        data-mm-status={toolGroupStatus(tools)}
        data-block={grouped ? 'tool-group' : undefined}
        data-block-open={grouped ? (open ? 'true' : 'false') : undefined}
        data-turn={turn}
        ref={anchorRef}
      >
        {grouped ? (
          <GroupHead
            tools={tools}
            thoughts={entries.length - tools.length}
            denied={tools.filter(isDenied).length}
            open={open}
            bodyId={bodyId}
            onToggle={toggle}
          />
        ) : null}
        <div
          className={`tool-run-body${grouped ? ' tool-group-body' : ''}${
            pinnedOnly ? ' is-pinned-only' : ''
          }`}
          data-mm-part="group-body"
          id={bodyId}
          aria-label={pinnedOnly ? 'Pinned failures' : undefined}
        >
          {pinnedOnly ? <PinnedHead /> : null}
          {entries.map((entry) =>
            entry.kind === 'thinking' ? (
              <ThinkingBlock
                key={entry.key}
                entry={entry}
                turn={turn}
                onOpenChange={onRowOpenChange}
              />
            ) : (
              <ToolRow
                key={entry.key}
                entry={entry}
                model={model}
                turn={turn}
                pinned={isPinned(entry)}
                onOpenChange={onRowOpenChange}
              />
            ),
          )}
        </div>
      </section>
    </HoldOpenRow>
  )
}, sameToolGroup)
