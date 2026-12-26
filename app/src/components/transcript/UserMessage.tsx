import type { ReactNode } from 'react'
import type { TextEntry } from '../../model'
import { Markdown } from '../Markdown'
import { Tooltip } from '../Tooltip'
import { DisclosureHead } from '../ui/DisclosureHead'
import { useUserClamp } from './useUserClamp'

/**
 * A sent prompt runs in bash when its first non-space character is `!`. The
 * bang is display syntax, not part of the command, so the runnable text starts
 * after it and any whitespace that follows. A bare `!` is not a command: it
 * falls back to the normal prompt so the transcript never invents an empty
 * line. Only the main-thread user prompt qualifies; a subagent task prompt is
 * model-authored text even when it starts with a bang.
 */
function bashCommandFor(entry: TextEntry): string | null {
  if (entry.parentToolUseId !== null) return null
  const trimmed = entry.text.trimStart()
  if (!trimmed.startsWith('!')) return null
  const command = trimmed.slice(1).trimStart()
  return command.length > 0 ? command : null
}

function BashPrompt({ command }: { command: string }) {
  return (
    <div className="text-bash">
      <div className="text-bash-kicker">
        <b>bash</b>
        <span className="text-bash-sep" aria-hidden="true">
          ·
        </span>
        <span>shell command</span>
      </div>
      <div className="text-bash-line">
        <span className="text-bash-mark" aria-hidden="true">
          ❯
        </span>
        <code className="text-bash-command">{command}</code>
      </div>
    </div>
  )
}

function UserText({ entry }: { entry: TextEntry }) {
  if (!entry.text) {
    return entry.attachments?.length ? (
      <span className="text-attachment-only">attachments only</span>
    ) : null
  }
  const command = bashCommandFor(entry)
  return command !== null ? (
    <BashPrompt command={command} />
  ) : (
    <Markdown text={entry.text} />
  )
}

/**
 * 05 compact label gutter, mirrored right. The row still spans the full
 * transcript; only the content column and the 72px (58px narrow) label
 * gutter move. The 2px quote rule belongs to the body wrapper so it spans
 * the prose and the attachment strip as one edge.
 */
export function UserMessage({
  entry,
  turn,
  badge,
  attachments,
}: {
  entry: TextEntry
  turn?: number
  badge: ReactNode
  attachments: ReactNode
}) {
  const clamp = useUserClamp(entry.text)
  const clamped = clamp.collapsible && !clamp.open

  return (
    <article
      className="text-entry text-user"
      data-mm-kind="text"
      data-mm-role={entry.role}
      data-turn={turn}
      ref={clamp.anchorRef}
    >
      <div
        className={`text-user-main${clamp.collapsible ? ' is-collapsible' : ''}`}
      >
        <div className="text-user-body">
          <div
            className={`text-body${clamped ? ' is-clamped' : ''}`}
            data-mm-part="text"
            id={clamp.bodyId}
            ref={clamp.bodyRef}
            style={
              clamped && clamp.clampHeight > 0
                ? { maxHeight: `${clamp.clampHeight}px` }
                : undefined
            }
          >
            <UserText entry={entry} />
            {clamped ? (
              <span
                className="text-clamp-ellipsis"
                data-mm-part="ellipsis"
                aria-hidden="true"
              >
                {'…'}
              </span>
            ) : null}
          </div>
          {attachments}
        </div>
        <div className="text-user-gutter">
          <span className="text-role">{entry.role}</span>
          {badge}
          {clamp.collapsible ? (
            <Tooltip content={clamp.open ? 'Collapse message' : 'Expand message'}>
              <DisclosureHead
                open={clamp.open}
                bodyId={clamp.bodyId}
                onToggle={clamp.toggle}
                chevron={false}
                className="text-button text-user-toggle"
              >
                {clamp.open ? 'collapse' : 'expand'}
              </DisclosureHead>
            </Tooltip>
          ) : null}
        </div>
      </div>
    </article>
  )
}
